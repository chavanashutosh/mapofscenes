/**
 * One-shot import: data/locations.json + data/studio-locations.json + data/titles.json
 * (+ data/title-extras.json: Commons posters, credits and fun facts) → Postgres.
 *
 * Usage:
 *   DATABASE_URL=postgres://... npx tsx scripts/import-locations-json.ts
 */
import "dotenv/config";
import { promises as fs } from "fs";
import path from "path";
import { sql } from "drizzle-orm";
import { getDb } from "../src/lib/db/client";
import { filmLocationToRow } from "../src/lib/db/map-row";
import { locations, titles } from "../src/lib/db/schema";
import type { FilmLocation } from "../src/lib/types";

type TitleRow = [
  string,
  string,
  string,
  0 | 1,
  number,
  string,
  string,
  number,
  string[],
];

/** [qid, posterFile, posterCredit, posterLicence, facts] — see data/title-extras.json */
type ExtrasRow = [string, string, string, string, unknown[] | null];

const COMMONS = "https://en.wikipedia.org/wiki/Special:FilePath/";

function normalizeSearch(title: string, original: string): string {
  const parts = [title, original].filter(Boolean).join(" ");
  return parts
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  const dataDir = path.join(process.cwd(), "data");
  const [main, studio, titlesFile] = await Promise.all([
    readJson<FilmLocation[]>(path.join(dataDir, "locations.json"), []),
    readJson<FilmLocation[]>(path.join(dataDir, "studio-locations.json"), []),
    readJson<{ rows?: TitleRow[] }>(path.join(dataDir, "titles.json"), { rows: [] }),
  ]);

  const seen = new Set<string>();
  const all: FilmLocation[] = [];
  for (const loc of [...main, ...studio]) {
    if (seen.has(loc.id)) continue;
    seen.add(loc.id);
    all.push(loc);
  }

  console.log(`Importing ${all.length} locations…`);
  const db = getDb();

  // Ensure tables exist (drizzle-kit migrate preferred; push schema for bootstrap).
  await db.execute(sql`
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
  `);
  await db.execute(sql`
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
  `);
  await db.execute(sql`ALTER TABLE titles ADD COLUMN IF NOT EXISTS poster_credit text`);
  await db.execute(sql`ALTER TABLE titles ADD COLUMN IF NOT EXISTS facts jsonb`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_search_cache (
      cache_key text PRIMARY KEY,
      value jsonb NOT NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS ai_search_cache_expires_idx ON ai_search_cache (expires_at)`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_rate_limits (
      client_key text PRIMARY KEY,
      window_start timestamptz NOT NULL,
      count integer NOT NULL
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_status_lat_lng_idx ON locations (status, lat, lng)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_status_country_idx ON locations (status, country)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_status_kind_idx ON locations (status, kind)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_status_year_idx ON locations (status, year)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_title_qid_idx ON locations (title_qid)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_title_idx ON locations (title)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS locations_name_idx ON locations (name)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS titles_search_text_idx ON titles (search_text)`);

  // EXTRAS_ONLY=1 skips the location/title upserts and only applies data/title-extras.json.
  const extrasOnly = process.env.EXTRAS_ONLY === "1";
  const batchSize = 500;
  for (let i = 0; !extrasOnly && i < all.length; i += batchSize) {
    const batch = all.slice(i, i + batchSize).map(filmLocationToRow);
    await db
      .insert(locations)
      .values(batch)
      .onConflictDoUpdate({
        target: locations.id,
        set: {
          name: sql`excluded.name`,
          title: sql`excluded.title`,
          kind: sql`excluded.kind`,
          year: sql`excluded.year`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          country: sql`excluded.country`,
          summary: sql`excluded.summary`,
          imageUrl: sql`excluded.image_url`,
          imageCredit: sql`excluded.image_credit`,
          imageLicence: sql`excluded.image_licence`,
          posterUrl: sql`excluded.poster_url`,
          posterCredit: sql`excluded.poster_credit`,
          posterLicence: sql`excluded.poster_licence`,
          wikipediaUrls: sql`excluded.wikipedia_urls`,
          sourceUrls: sql`excluded.source_urls`,
          status: sql`excluded.status`,
          titleQid: sql`excluded.title_qid`,
          submittedBy: sql`excluded.submitted_by`,
          submittedByEmail: sql`excluded.submitted_by_email`,
          updatedAt: sql`now()`,
        },
      });
    console.log(`  locations ${Math.min(i + batchSize, all.length)} / ${all.length}`);
  }

  const titleRows = extrasOnly ? [] : (titlesFile.rows ?? []);
  console.log(`Importing ${titleRows.length} titles…`);
  for (let i = 0; i < titleRows.length; i += batchSize) {
    const batch = titleRows.slice(i, i + batchSize).map((r) => ({
      qid: r[0],
      title: r[1],
      originalTitle: r[2] || null,
      kind: r[3] === 1 ? "series" : "movie",
      year: r[4] || null,
      country: r[5] || null,
      posterFile: r[6] || null,
      sitelinks: r[7] || 0,
      searchText: normalizeSearch(r[1], r[2] || ""),
    }));
    await db
      .insert(titles)
      .values(batch)
      .onConflictDoUpdate({
        target: titles.qid,
        set: {
          title: sql`excluded.title`,
          originalTitle: sql`excluded.original_title`,
          kind: sql`excluded.kind`,
          year: sql`excluded.year`,
          country: sql`excluded.country`,
          posterFile: sql`excluded.poster_file`,
          sitelinks: sql`excluded.sitelinks`,
          searchText: sql`excluded.search_text`,
        },
      });
    console.log(`  titles ${Math.min(i + batchSize, titleRows.length)} / ${titleRows.length}`);
  }

  // Link locations -> titles: titles.json rows carry their location ids in column 8.
  const links: { id: string; qid: string }[] = [];
  for (const r of titleRows) for (const id of r[8] ?? []) links.push({ id, qid: r[0] });
  console.log(`Linking ${links.length} locations to titles…`);
  for (let i = 0; i < links.length; i += 1000) {
    const values = sql.join(
      links.slice(i, i + 1000).map((l) => sql`(${l.id}, ${l.qid})`),
      sql`, `,
    );
    await db.execute(sql`
      UPDATE locations AS l SET title_qid = v.qid
      FROM (VALUES ${values}) AS v(id, qid)
      WHERE l.id = v.id AND l.title_qid IS DISTINCT FROM v.qid
    `);
  }

  // Posters, credits and fun facts for titles (+ fill missing location posters).
  const extras = await readJson<{ rows?: ExtrasRow[] }>(path.join(dataDir, "title-extras.json"), {
    rows: [],
  });
  const extraRows = extras.rows ?? [];
  console.log(`Applying extras to ${extraRows.length} titles…`);
  for (let i = 0; i < extraRows.length; i += 500) {
    const chunk = extraRows.slice(i, i + 500);
    const values = sql.join(
      chunk.map(
        ([qid, file, credit, licence, facts]) =>
          sql`(${qid}, ${file || null}, ${[credit, licence].filter(Boolean).join(" · ") || null}, ${facts ? JSON.stringify(facts) : null})`,
      ),
      sql`, `,
    );
    await db.execute(sql`
      UPDATE titles AS t SET
        poster_file = COALESCE(v.pf, t.poster_file),
        poster_credit = COALESCE(v.pc, t.poster_credit),
        facts = COALESCE(v.f::jsonb, t.facts)
      FROM (VALUES ${values}) AS v(qid, pf, pc, f)
      WHERE t.qid = v.qid
    `);
    const withPoster = chunk.filter((r) => r[1]);
    if (withPoster.length) {
      const pv = sql.join(
        withPoster.map(
          ([qid, file, credit, licence]) =>
            sql`(${qid}, ${COMMONS + encodeURIComponent(file.replace(/ /g, "_"))}, ${credit || "Wikimedia Commons"}, ${[licence, "Wikimedia Commons"].filter(Boolean).join(" · ")})`,
        ),
        sql`, `,
      );
      await db.execute(sql`
        UPDATE locations AS l SET poster_url = v.url, poster_credit = v.pc, poster_licence = v.pl
        FROM (VALUES ${pv}) AS v(qid, url, pc, pl)
        WHERE l.title_qid = v.qid AND COALESCE(l.poster_url, '') = ''
      `);
    }
    if ((i / 500) % 40 === 0) console.log(`  extras ${Math.min(i + 500, extraRows.length)} / ${extraRows.length}`);
  }

  // Fast local substring search (titles, places, countries). Each step is
  // guarded so a missing pg_trgm extension never fails the import.
  try {
    await db.execute(sql`ALTER TABLE titles ADD COLUMN IF NOT EXISTS fact_text text GENERATED ALWAYS AS (lower(search_text || ' ' || COALESCE(facts::text, ''))) STORED`);
  } catch (err) {
    console.warn("titles.fact_text skipped:", (err as Error).message);
  }
  try {
    await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
  } catch (err) {
    console.warn("pg_trgm extension skipped:", (err as Error).message);
  }
  const searchIndexes = [
    sql`CREATE INDEX IF NOT EXISTS titles_search_text_trgm_idx ON titles USING gin (search_text gin_trgm_ops)`,
    sql`CREATE INDEX IF NOT EXISTS titles_search_text_pattern_idx ON titles (search_text text_pattern_ops)`,
    sql`CREATE INDEX IF NOT EXISTS titles_fact_text_trgm_idx ON titles USING gin (fact_text gin_trgm_ops)`,
    sql`CREATE INDEX IF NOT EXISTS titles_sitelinks_idx ON titles (sitelinks DESC)`,
    sql`CREATE INDEX IF NOT EXISTS locations_name_trgm_idx ON locations USING gin (name gin_trgm_ops) WHERE status = 'published'`,
    sql`CREATE INDEX IF NOT EXISTS locations_title_trgm_idx ON locations USING gin (title gin_trgm_ops) WHERE status = 'published'`,
    sql`CREATE INDEX IF NOT EXISTS locations_country_trgm_idx ON locations USING gin (country gin_trgm_ops) WHERE status = 'published'`,
    sql`CREATE INDEX IF NOT EXISTS locations_status_kind_year_idx ON locations (status, kind, year)`,
  ];
  for (const statement of searchIndexes) {
    try {
      await db.execute(statement);
    } catch (err) {
      console.warn("search index skipped:", (err as Error).message);
    }
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
