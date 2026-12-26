/**
 * Production bootstrap: load data/*.json into Postgres.
 * - Locations import if locations table is empty
 * - Titles import if titles table is empty (includes movies with 0 locations)
 * - Title extras (posters, credits, fun facts) if no title has facts yet
 * Uses the `postgres` package only (copied into the runner image).
 */
import { readFile, stat } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
// Prefer /app/seed (image layers) over /app/data (often a persistent volume that can lag).
const seedDirs = [path.join(root, "seed"), path.join(root, "data")];
const force = process.env.FORCE_IMPORT === "1";
const forceFacts = force || process.env.BACKFILL_FACTS === "1";

async function resolveSeedFile(name) {
  for (const dir of seedDirs) {
    const candidate = path.join(dir, name);
    try {
      await stat(candidate);
      return candidate;
    } catch {
      /* try next */
    }
  }
  return path.join(seedDirs[seedDirs.length - 1], name);
}

async function readJson(filePath, fallback) {
  try {
    const info = await stat(filePath);
    console.log(
      `[bootstrap-import] reading ${path.basename(filePath)} (${Math.round(info.size / 1e6)}MB)…`,
    );
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    console.warn(
      `[bootstrap-import] failed to read ${path.basename(filePath)}:`,
      err?.message || err,
    );
    return fallback;
  }
}

function normalizeSearch(title, original) {
  return [title, original]
    .filter(Boolean)
    .join(" ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function rowFromLocation(loc) {
  return {
    id: loc.id,
    name: loc.name ?? "",
    title: loc.title ?? "",
    kind: loc.kind === "series" ? "series" : "movie",
    year: loc.year ?? null,
    lat: Number(loc.lat),
    lng: Number(loc.lng),
    country: loc.country ?? "",
    summary: loc.summary ?? "",
    image_url: loc.imageUrl ?? loc.image_url ?? "",
    image_credit: loc.imageCredit ?? loc.image_credit ?? null,
    image_licence: loc.imageLicence ?? loc.image_licence ?? null,
    poster_url: loc.posterUrl ?? loc.poster_url ?? null,
    poster_credit: loc.posterCredit ?? loc.poster_credit ?? null,
    poster_licence: loc.posterLicence ?? loc.poster_licence ?? null,
    wikipedia_urls: JSON.stringify(loc.wikipediaUrls ?? loc.wikipedia_urls ?? []),
    source_urls: JSON.stringify(loc.sourceUrls ?? loc.source_urls ?? []),
    status: loc.status ?? "published",
    title_qid: loc.titleQid ?? loc.title_qid ?? null,
    submitted_by: loc.submittedBy ?? loc.submitted_by ?? null,
    submitted_by_email: loc.submittedByEmail ?? loc.submitted_by_email ?? null,
  };
}

async function ensureSchema(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS locations (
      id text PRIMARY KEY,
      name text NOT NULL,
      title text NOT NULL,
      kind text NOT NULL,
      year integer,
      lat real NOT NULL,
      lng real NOT NULL,
      country text NOT NULL,
      summary text NOT NULL DEFAULT '',
      image_url text NOT NULL DEFAULT '',
      image_credit text,
      image_licence text,
      poster_url text,
      poster_credit text,
      poster_licence text,
      wikipedia_urls text,
      source_urls text,
      status text NOT NULL DEFAULT 'published',
      title_qid text,
      submitted_by text,
      submitted_by_email text,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS titles (
      qid text PRIMARY KEY,
      title text NOT NULL,
      original_title text,
      kind text NOT NULL,
      year integer,
      country text,
      poster_file text,
      sitelinks integer NOT NULL DEFAULT 0,
      search_text text NOT NULL DEFAULT ''
    )
  `;
  await sql`ALTER TABLE titles ADD COLUMN IF NOT EXISTS poster_credit text`;
  await sql`ALTER TABLE titles ADD COLUMN IF NOT EXISTS facts jsonb`;
  await sql`
    CREATE TABLE IF NOT EXISTS ai_search_cache (
      cache_key text PRIMARY KEY,
      value jsonb NOT NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS ai_search_cache_expires_idx ON ai_search_cache (expires_at)`;
  await sql`
    CREATE TABLE IF NOT EXISTS ai_rate_limits (
      client_key text PRIMARY KEY,
      window_start timestamptz NOT NULL,
      count integer NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS locations_status_lat_lng_idx ON locations (status, lat, lng)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_status_country_idx ON locations (status, country)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_status_kind_idx ON locations (status, kind)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_status_year_idx ON locations (status, year)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_title_qid_idx ON locations (title_qid)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_title_idx ON locations (title)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_name_idx ON locations (name)`;
  await sql`CREATE INDEX IF NOT EXISTS titles_search_text_idx ON titles (search_text)`;
  // Speeds up sidebar list GROUP BY title/kind/year and map browse.
  await sql`CREATE INDEX IF NOT EXISTS locations_status_title_kind_year_idx ON locations (status, title, kind, year)`;
  await sql`CREATE INDEX IF NOT EXISTS locations_status_name_lower_idx ON locations (status, lower(name), lower(country))`;
}

async function applyDatabaseOptimizations(sql) {
  try {
    await sql`
      CREATE MATERIALIZED VIEW IF NOT EXISTS map_catalog_stats AS
      SELECT
        COUNT(*)::int AS total,
        SUM(CASE WHEN kind = 'movie' THEN 1 ELSE 0 END)::int AS movies,
        MIN(year) AS year_min,
        MAX(year) AS year_max
      FROM locations
      WHERE status = 'published'
    `;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS map_catalog_stats_singleton_idx ON map_catalog_stats ((true))`;
  } catch (err) {
    console.warn("[bootstrap-import] map_catalog_stats:", err?.message || err);
  }
  try {
    await sql`CREATE INDEX IF NOT EXISTS locations_published_lat_lng_idx ON locations (lat, lng) WHERE status = 'published'`;
  } catch (err) {
    console.warn("[bootstrap-import] published lat/lng index:", err?.message || err);
  }
  // Local search indexes. Every step is guarded so a missing extension or a
  // restricted database role never stops the app from booting.
  try {
    await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
  } catch (err) {
    console.warn("[bootstrap-import] pg_trgm extension:", err?.message || err);
  }
  try {
    await sql`
      ALTER TABLE titles
        ADD COLUMN IF NOT EXISTS fact_text text
        GENERATED ALWAYS AS (lower(search_text || ' ' || COALESCE(facts::text, ''))) STORED
    `;
  } catch (err) {
    console.warn("[bootstrap-import] titles.fact_text:", err?.message || err);
  }
  const searchIndexes = [
    `CREATE INDEX IF NOT EXISTS titles_search_text_trgm_idx ON titles USING gin (search_text gin_trgm_ops)`,
    `CREATE INDEX IF NOT EXISTS titles_search_text_pattern_idx ON titles (search_text text_pattern_ops)`,
    `CREATE INDEX IF NOT EXISTS titles_fact_text_trgm_idx ON titles USING gin (fact_text gin_trgm_ops)`,
    `CREATE INDEX IF NOT EXISTS titles_sitelinks_idx ON titles (sitelinks DESC)`,
    `CREATE INDEX IF NOT EXISTS locations_name_trgm_idx ON locations USING gin (name gin_trgm_ops) WHERE status = 'published'`,
    `CREATE INDEX IF NOT EXISTS locations_title_trgm_idx ON locations USING gin (title gin_trgm_ops) WHERE status = 'published'`,
    `CREATE INDEX IF NOT EXISTS locations_country_trgm_idx ON locations USING gin (country gin_trgm_ops) WHERE status = 'published'`,
    `CREATE INDEX IF NOT EXISTS locations_status_kind_year_idx ON locations (status, kind, year)`,
  ];
  for (const statement of searchIndexes) {
    try {
      await sql.unsafe(statement);
    } catch (err) {
      console.warn("[bootstrap-import] search index:", err?.message || err);
    }
  }
  try {
    await sql`REFRESH MATERIALIZED VIEW map_catalog_stats`;
  } catch (err) {
    console.warn("[bootstrap-import] refresh map_catalog_stats:", err?.message || err);
  }
  try {
    await sql`ANALYZE locations`;
    await sql`ANALYZE titles`;
  } catch (err) {
    console.warn("[bootstrap-import] ANALYZE:", err?.message || err);
  }
}

async function catalogueNeedsSeed(sql) {
  if (force) return true;
  return (await readMeta(sql, "catalogue_seeded")) !== "1";
}

async function importLocations(sql) {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM locations`;
  const refresh = await catalogueNeedsSeed(sql);
  if (count > 0 && !refresh) {
    console.log(`[bootstrap-import] ${count} locations already present — skip locations`);
    return false;
  }
  if (count > 0) {
    console.log(`[bootstrap-import] ${count} locations present — seeding catalogue updates`);
  }

  const mainLocs = await readJson(await resolveSeedFile("locations.json"), []);
  const studio = await readJson(await resolveSeedFile("studio-locations.json"), []);
  const seen = new Set();
  const all = [];
  for (const loc of [...mainLocs, ...studio]) {
    if (!loc?.id || seen.has(loc.id)) continue;
    seen.add(loc.id);
    all.push(rowFromLocation(loc));
  }

  console.log(`[bootstrap-import] Importing ${all.length} locations…`);
  const batchSize = 500;
  for (let i = 0; i < all.length; i += batchSize) {
    const batch = all.slice(i, i + batchSize);
    await sql`
      INSERT INTO locations ${sql(
        batch,
        "id",
        "name",
        "title",
        "kind",
        "year",
        "lat",
        "lng",
        "country",
        "summary",
        "image_url",
        "image_credit",
        "image_licence",
        "poster_url",
        "poster_credit",
        "poster_licence",
        "wikipedia_urls",
        "source_urls",
        "status",
        "title_qid",
        "submitted_by",
        "submitted_by_email",
      )}
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        title = EXCLUDED.title,
        kind = EXCLUDED.kind,
        year = EXCLUDED.year,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        country = EXCLUDED.country,
        summary = EXCLUDED.summary,
        image_url = EXCLUDED.image_url,
        image_credit = EXCLUDED.image_credit,
        image_licence = EXCLUDED.image_licence,
        poster_url = EXCLUDED.poster_url,
        poster_credit = EXCLUDED.poster_credit,
        poster_licence = EXCLUDED.poster_licence,
        wikipedia_urls = EXCLUDED.wikipedia_urls,
        source_urls = EXCLUDED.source_urls,
        status = CASE
          WHEN locations.submitted_by IS NOT NULL THEN locations.status
          ELSE EXCLUDED.status
        END,
        title_qid = COALESCE(EXCLUDED.title_qid, locations.title_qid),
        submitted_by = COALESCE(locations.submitted_by, EXCLUDED.submitted_by),
        submitted_by_email = COALESCE(locations.submitted_by_email, EXCLUDED.submitted_by_email),
        updated_at = now()
    `;
    if ((i / batchSize) % 20 === 0 || i + batchSize >= all.length) {
      console.log(
        `[bootstrap-import] locations ${Math.min(i + batchSize, all.length)} / ${all.length}`,
      );
    }
  }
  return all.length > 0;
}

async function importTitles(sql) {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM titles`;
  const refresh = await catalogueNeedsSeed(sql);
  if (count > 0 && !refresh) {
    console.log(`[bootstrap-import] ${count} titles already present — skip titles`);
    return false;
  }
  if (count > 0) {
    console.log(`[bootstrap-import] ${count} titles present — seeding catalogue updates`);
  }

  // Load titles alone so we don't OOM alongside locations.json.
  const titlesFile = await readJson(await resolveSeedFile("titles.json"), { rows: [] });
  const titleRows = Array.isArray(titlesFile?.rows) ? titlesFile.rows : [];
  console.log(`[bootstrap-import] Importing ${titleRows.length} titles (includes 0-location titles)…`);

  const batchSize = 500;
  for (let i = 0; i < titleRows.length; i += batchSize) {
    const batch = titleRows.slice(i, i + batchSize).map((r) => ({
      qid: r[0],
      title: r[1],
      original_title: r[2] || null,
      kind: r[3] === 1 ? "series" : "movie",
      year: r[4] || null,
      country: r[5] || null,
      poster_file: r[6] || null,
      sitelinks: r[7] || 0,
      search_text: normalizeSearch(r[1], r[2] || ""),
    }));
    await sql`
      INSERT INTO titles ${sql(
        batch,
        "qid",
        "title",
        "original_title",
        "kind",
        "year",
        "country",
        "poster_file",
        "sitelinks",
        "search_text",
      )}
      ON CONFLICT (qid) DO UPDATE SET
        title = EXCLUDED.title,
        original_title = EXCLUDED.original_title,
        kind = EXCLUDED.kind,
        year = EXCLUDED.year,
        country = EXCLUDED.country,
        poster_file = COALESCE(NULLIF(EXCLUDED.poster_file, ''), titles.poster_file),
        sitelinks = EXCLUDED.sitelinks,
        search_text = EXCLUDED.search_text
    `;
    if ((i / batchSize) % 40 === 0 || i + batchSize >= titleRows.length) {
      console.log(
        `[bootstrap-import] titles ${Math.min(i + batchSize, titleRows.length)} / ${titleRows.length}`,
      );
    }
  }

  const links = [];
  for (const r of titleRows) for (const id of r[8] ?? []) links.push([id, r[0]]);
  console.log(`[bootstrap-import] Linking ${links.length} locations to title QIDs…`);
  for (let i = 0; i < links.length; i += 1000) {
    const chunk = links.slice(i, i + 1000);
    if (!chunk.length) continue;
    await sql`
      UPDATE locations AS l
      SET title_qid = v.qid
      FROM (VALUES ${sql(chunk)}) AS v(id, qid)
      WHERE l.id = v.id AND l.title_qid IS DISTINCT FROM v.qid
    `;
  }

  try {
    await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
    await sql`CREATE INDEX IF NOT EXISTS titles_search_text_trgm_idx ON titles USING gin (search_text gin_trgm_ops)`;
  } catch (err) {
    console.warn("[bootstrap-import] pg_trgm skipped:", err.message);
  }
  return titleRows.length > 0;
}

const COMMONS = "https://en.wikipedia.org/wiki/Special:FilePath/";

/** data/title-extras.json rows: [qid, posterFile, posterCredit, posterLicence, facts] */
function asFacts(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mergeMissingFacts(current, incoming) {
  const base = asFacts(current);
  const extra = asFacts(incoming);
  if (!extra.length) return base;
  const have = new Set(base.map((fact) => fact?.t).filter(Boolean));
  const missing = extra.filter((fact) => fact?.t && !have.has(fact.t));
  return missing.length ? [...base, ...missing] : base;
}

async function ensureBootstrapMeta(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS bootstrap_meta (
      key text PRIMARY KEY,
      value text NOT NULL
    )
  `;
}

async function readMeta(sql, key) {
  const rows = await sql`SELECT value FROM bootstrap_meta WHERE key = ${key}`;
  return rows[0]?.value ?? null;
}

async function writeMeta(sql, key, value) {
  await sql`
    INSERT INTO bootstrap_meta (key, value)
    VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}

async function genreFactCount(sql) {
  const [{ n }] = await sql`
    SELECT count(*)::int AS n
    FROM titles
    WHERE EXISTS (
      SELECT 1
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(facts) = 'array' THEN facts ELSE '[]'::jsonb END) f
      WHERE f->>'t' = 'genre'
    )
  `;
  return n;
}

/** Fill fact types the live catalogue is missing, without replacing facts already stored. */
async function backfillMissingFacts(sql) {
  const existingGenre = await genreFactCount(sql);
  const alreadyDone = (await readMeta(sql, "facts_backfilled")) === "1";
  // Live catalogue is ~37k titles, so a 50k genre cutoff would never skip.
  if (!forceFacts && (alreadyDone || existingGenre >= 20_000)) {
    if (!alreadyDone) await writeMeta(sql, "facts_backfilled", "1");
    console.log(`[bootstrap-import] ${existingGenre} titles already have genre facts — skip fact backfill`);
    return 0;
  }
  const file = await readJson(await resolveSeedFile("title-extras.json"), { rows: [] });
  const rows = Array.isArray(file?.rows) ? file.rows : [];
  if (!rows.length) {
    console.warn("[bootstrap-import] title-extras.json missing — skip fact backfill");
    return 0;
  }
  console.log(`[bootstrap-import] Backfilling missing facts from ${rows.length} seed rows…`);
  let updated = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const chunk = rows.slice(i, i + 400);
    const qids = chunk.map((row) => row[0]).filter(Boolean);
    if (!qids.length) continue;
    const current = await sql`
      SELECT qid, poster_file, facts FROM titles WHERE qid = ANY(${qids})
    `;
    const byQid = new Map(current.map((row) => [row.qid, row]));
    const values = [];
    for (const [qid, posterFile, , , facts] of chunk) {
      const row = byQid.get(qid);
      if (!row) continue;
      const merged = mergeMissingFacts(row.facts, facts);
      const nextPoster = row.poster_file || posterFile || null;
      const factsChanged = JSON.stringify(asFacts(row.facts)) !== JSON.stringify(merged);
      const posterChanged = !row.poster_file && Boolean(posterFile);
      if (!factsChanged && !posterChanged) continue;
      values.push([qid, nextPoster, JSON.stringify(merged)]);
    }
    if (!values.length) continue;
    await sql`
      UPDATE titles AS t SET
        poster_file = COALESCE(NULLIF(t.poster_file, ''), v.pf),
        facts = v.f::jsonb
      FROM (VALUES ${sql(values)}) AS v(qid, pf, f)
      WHERE t.qid = v.qid
    `;
    updated += values.length;
  }
  console.log(`[bootstrap-import] backfilled facts on ${updated} titles`);
  await writeMeta(sql, "facts_backfilled", "1");
  return updated;
}

/** Add seed photos only where the live row has no photo yet. */
async function backfillMissingPhotos(sql) {
  if (!force && (await readMeta(sql, "photos_backfilled")) === "1") {
    console.log("[bootstrap-import] photo backfill already done — skip");
    return 0;
  }
  const [{ missing }] = await sql`
    SELECT count(*)::int AS missing FROM locations WHERE coalesce(image_url, '') = ''
  `;
  if (!missing) {
    await writeMeta(sql, "photos_backfilled", "1");
    console.log("[bootstrap-import] no missing location photos — skip photo backfill");
    return 0;
  }
  let updated = 0;
  let readAny = false;
  for (const name of ["locations.json", "studio-locations.json"]) {
    const rows = await readJson(await resolveSeedFile(name), []);
    if (!Array.isArray(rows) || !rows.length) continue;
    readAny = true;
    const photos = rows
      .filter((row) => row?.id && String(row.imageUrl || "").trim())
      .map((row) => [row.id, String(row.imageUrl).trim(), row.imageCredit || null, row.imageLicence || null]);
    for (let i = 0; i < photos.length; i += 400) {
      const chunk = photos.slice(i, i + 400);
      const result = await sql`
        UPDATE locations AS l SET
          image_url = v.url,
          image_credit = COALESCE(NULLIF(l.image_credit, ''), v.credit),
          image_licence = COALESCE(NULLIF(l.image_licence, ''), v.licence)
        FROM (VALUES ${sql(chunk)}) AS v(id, url, credit, licence)
        WHERE l.id = v.id AND coalesce(l.image_url, '') = ''
      `;
      updated += result.count ?? 0;
    }
  }
  console.log(`[bootstrap-import] filled ${updated} missing location photos`);
  if (readAny) await writeMeta(sql, "photos_backfilled", "1");
  return updated;
}

async function rewriteCommonsPosterUrls(sql) {
  const result = await sql`
    UPDATE locations
    SET poster_url = replace(
      poster_url,
      'https://commons.wikimedia.org/wiki/Special:FilePath/',
      'https://en.wikipedia.org/wiki/Special:FilePath/'
    )
    WHERE poster_url LIKE 'https://commons.wikimedia.org/wiki/Special:FilePath/%'
  `;
  console.log(`[bootstrap-import] rewrote ${result.count ?? 0} Commons poster URLs`);
}

async function importTitleExtras(sql) {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM titles WHERE facts IS NOT NULL`;
  if (count > 0 && !force) {
    console.log(`[bootstrap-import] ${count} titles already have facts — skip extras`);
    return;
  }
  const file = await readJson(await resolveSeedFile("title-extras.json"), { rows: [] });
  const rows = Array.isArray(file?.rows) ? file.rows : [];
  console.log(`[bootstrap-import] Applying extras to ${rows.length} titles…`);
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const values = chunk.map(([qid, pf, credit, licence, facts]) => [
      qid,
      pf || null,
      [credit, licence].filter(Boolean).join(" · ") || null,
      facts ? JSON.stringify(facts) : null,
    ]);
    await sql`
      UPDATE titles AS t SET
        poster_file = COALESCE(v.pf, t.poster_file),
        poster_credit = COALESCE(v.pc, t.poster_credit),
        facts = COALESCE(v.f::jsonb, t.facts)
      FROM (VALUES ${sql(values)}) AS v(qid, pf, pc, f)
      WHERE t.qid = v.qid
    `;
    const pv = chunk
      .filter((r) => r[1])
      .map(([qid, pf, credit, licence]) => [
        qid,
        COMMONS + encodeURIComponent(String(pf).replace(/ /g, "_")),
        credit || "Wikimedia Commons",
        [licence, "Wikimedia Commons"].filter(Boolean).join(" · "),
      ]);
    if (pv.length) {
      await sql`
        UPDATE locations AS l SET poster_url = v.url, poster_credit = v.pc, poster_licence = v.pl
        FROM (VALUES ${sql(pv)}) AS v(qid, url, pc, pl)
        WHERE l.title_qid = v.qid AND COALESCE(l.poster_url, '') = ''
      `;
    }
  }
}

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.log("[bootstrap-import] DATABASE_URL missing — skip");
    return;
  }

  const sql = postgres(url, { max: 4, idle_timeout: 20, prepare: false });
  try {
    await ensureSchema(sql);
    await ensureBootstrapMeta(sql);
    const seededLocations = await importLocations(sql);
    // Free location heap before parsing titles.json (~40MB / 543k rows).
    if (typeof global.gc === "function") global.gc();
    const seededTitles = await importTitles(sql);
    if (seededLocations && seededTitles) {
      await writeMeta(sql, "catalogue_seeded", "1");
      console.log("[bootstrap-import] catalogue seed complete");
    }
    await importTitleExtras(sql);
    const filledFacts = await backfillMissingFacts(sql);
    await backfillMissingPhotos(sql);
    await rewriteCommonsPosterUrls(sql);
    if (filledFacts > 0) {
      await sql`DELETE FROM ai_search_cache`.catch(() => {});
    }
    await applyDatabaseOptimizations(sql);
    console.log("[bootstrap-import] Done.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("[bootstrap-import] failed:", err);
  process.exitCode = 1;
});
