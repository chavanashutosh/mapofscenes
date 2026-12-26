/**
 * Enrich Map of Scenes from free Wikidata / Wikipedia data.
 *
 * Stages (run all with no argument, or pick one):
 *   locations — add missing filming locations (Wikidata P915 + coordinates)
 *   facts     — add more fun facts (narrative location P840, screenwriter P58,
 *               cinematography P344, editing P1040) to existing titles
 *   titles    — add well-known films and series that are missing from the catalogue
 *   posters   — backfill missing poster files from English Wikipedia page images
 *   location-photos — add Commons place photos (P18) to locations without one
 *   facts-extra — add cast, genre, runtime, awards facts to popular titles without facts
 *
 * Usage: node scripts/enrich-wikidata.mjs [locations|facts|titles|location-photos ...] [title-limit]
 * Example: node scripts/enrich-wikidata.mjs location-photos 20000
 * Safe to re-run: every insert is idempotent (dedupe by title+place name/distance,
 * facts skipped when the same fact already exists, titles inserted only when new).
 */
import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  try {
    const raw = readFileSync(path.join(root, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {
    /* ignore */
  }
}
loadEnv();
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 2, idle_timeout: 20 });

const UA = {
  "User-Agent": "MapOfScenes/1.0 (https://mapofscenes.com; info@mapofscenes.com)",
  Accept: "application/sparql-results+json",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sparql(query, { retries = 3, timeoutMs = 180_000 } = {}) {
  const url =
    "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query);
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: UA,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`SPARQL ${res.status}`);
      const text = await res.text();
      return JSON.parse(text);
    } catch (err) {
      lastErr = err;
      console.warn(`  SPARQL attempt ${attempt} failed: ${err.message}`);
      await sleep(4000 * attempt);
    }
  }
  throw lastErr;
}

const qidOf = (uri) => String(uri || "").split("/").pop();
const isQidLabel = (label) => /^Q\d+$/.test(label || "");

function slugify(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function parsePoint(wkt) {
  const m = String(wkt || "").match(/Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i);
  if (!m) return null;
  const lng = Number(m[1]);
  const lat = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

/* ------------------------------ stage: locations ----------------------------- */

async function fetchLabels(ids) {
  const labels = new Map();
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50);
    const url =
      "https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&formatversion=2" +
      `&ids=${batch.join("|")}&props=labels&languages=en`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`wbgetentities ${res.status}`);
        const data = await res.json();
        for (const [id, e] of Object.entries(data.entities || {})) {
          const label = e.labels?.en?.value;
          if (label) labels.set(id, label);
        }
        break;
      } catch (err) {
        if (attempt === 3) console.warn(`  label batch failed: ${err.message}`);
        await sleep(1200 * attempt);
      }
    }
    if (i > 0 && i % 1000 === 0) console.log(`  labels ${i} / ${list.length}`);
    await sleep(40);
  }
  return labels;
}

async function stageLocations() {
  console.log("[locations] querying Wikidata for filming locations (P915)…");
  // No label service here: labels are resolved in batches afterwards (much faster).
  const data = await sparql(`
    SELECT ?film ?loc ?coord ?country WHERE {
      VALUES ?type { wd:Q11424 wd:Q5398426 }
      ?film wdt:P31/wdt:P279* ?type; wdt:P915 ?loc.
      ?loc wdt:P625 ?coord.
      OPTIONAL { ?loc wdt:P17 ?country. }
    }
  `);
  const rows = data.results.bindings;
  console.log(`[locations] Wikidata rows: ${rows.length}`);

  const locIds = rows.map((b) => qidOf(b.loc?.value));
  const countryIds = rows.map((b) => qidOf(b.country?.value)).filter(Boolean);
  console.log(`[locations] resolving labels for ${new Set(locIds).size} places…`);
  const labels = await fetchLabels([...locIds, ...countryIds]);
  console.log(`[locations] labels resolved: ${labels.size}`);

  console.log("[locations] loading existing titles and locations…");
  const titleRows = await sql`
    SELECT qid, title, kind, year, country, poster_file, poster_credit
    FROM titles
  `;
  const titlesByQid = new Map(titleRows.map((t) => [t.qid, t]));

  const existing = await sql`
    SELECT id, title_qid, lower(name) AS name, lat, lng
    FROM locations
    WHERE title_qid IS NOT NULL OR status = 'published'
  `;
  const usedIds = new Set();
  const byTitle = new Map();
  for (const row of await sql`SELECT id FROM locations`) usedIds.add(row.id);
  for (const row of existing) {
    if (!row.title_qid) continue;
    let list = byTitle.get(row.title_qid);
    if (!list) byTitle.set(row.title_qid, (list = []));
    list.push(row);
  }

  const candidates = [];
  let skippedNoTitle = 0;
  let skippedDup = 0;
  for (const b of rows) {
    const filmQid = qidOf(b.film?.value);
    const title = titlesByQid.get(filmQid);
    if (!title) {
      skippedNoTitle++;
      continue;
    }
    const point = parsePoint(b.coord?.value);
    if (!point) continue;
    const locId = qidOf(b.loc?.value);
    const placeName = labels.get(locId) && !isQidLabel(labels.get(locId)) ? labels.get(locId) : "";
    if (!placeName) continue;
    const countryId = qidOf(b.country?.value);
    const country =
      (labels.get(countryId) && !isQidLabel(labels.get(countryId)) ? labels.get(countryId) : "") ||
      title.country ||
      "";
    if (!country) continue;

    const nameKey = placeName.toLowerCase();
    const list = byTitle.get(filmQid) || [];
    const dup = list.some(
      (loc) =>
        loc.name === nameKey ||
        haversineMeters(loc.lat, loc.lng, point.lat, point.lng) < 400,
    );
    if (dup) {
      skippedDup++;
      continue;
    }
    // Dedupe within this run too.
    list.push({
      id: "",
      title_qid: filmQid,
      name: nameKey,
      lat: point.lat,
      lng: point.lng,
    });
    byTitle.set(filmQid, list);

    let id = slugify(`${title.title}-${placeName}`);
    if (!id) id = `loc-${filmQid.toLowerCase()}`;
    let unique = id;
    let n = 2;
    while (usedIds.has(unique)) unique = `${id}-${n++}`;
    usedIds.add(unique);

    const yearPart = title.year ? ` (${title.year})` : "";
    candidates.push({
      id: unique,
      name: placeName,
      title: title.title,
      kind: title.kind === "series" ? "series" : "movie",
      year: title.year ?? null,
      lat: point.lat,
      lng: point.lng,
      country,
      summary: `Filming location for ${title.title}${yearPart}, according to its Wikidata entry.`,
      image_url: "",
      image_credit: null,
      image_licence: null,
      poster_url: null,
      poster_credit: null,
      poster_licence: null,
      wikipedia_urls: null,
      source_urls: JSON.stringify([`https://www.wikidata.org/wiki/${filmQid}`]),
      status: "published",
      title_qid: filmQid,
      submitted_by: null,
      submitted_by_email: null,
    });
  }

  console.log(
    `[locations] new: ${candidates.length}, skipped (title not in catalogue): ${skippedNoTitle}, already present: ${skippedDup}`,
  );

  const batchSize = 400;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    await sql`
      INSERT INTO locations ${sql(batch, [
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
      ])}
      ON CONFLICT (id) DO NOTHING
    `;
    if ((i / batchSize) % 10 === 0) {
      console.log(`  inserted ${Math.min(i + batchSize, candidates.length)} / ${candidates.length}`);
    }
  }

  // Fill the poster on new pins when the title already has one.
  const withPoster = candidates.filter((c) => titlesByQid.get(c.title_qid)?.poster_file);
  const posterByQid = new Map(
    withPoster.map((c) => {
      const t = titlesByQid.get(c.title_qid);
      return [
        c.title_qid,
        `https://en.wikipedia.org/wiki/Special:FilePath/${encodeURIComponent(t.poster_file.replace(/ /g, "_"))}?width=500`,
      ];
    }),
  );
  for (const [qid, url] of posterByQid) {
    const ids = withPoster.filter((c) => c.title_qid === qid).map((c) => c.id);
    await sql`
      UPDATE locations SET poster_url = ${url}, poster_credit = COALESCE(poster_credit, 'Wikimedia Commons')
      WHERE id = ANY(${ids}) AND COALESCE(poster_url, '') = ''
    `;
  }

  try {
    await sql`REFRESH MATERIALIZED VIEW map_catalog_stats`;
    console.log("[locations] refreshed map_catalog_stats");
  } catch (err) {
    console.warn("[locations] could not refresh map_catalog_stats:", err.message);
  }
  return candidates.length;
}

/* -------------------------------- stage: facts ------------------------------- */

async function stageFacts() {
  // Enrich titles that already have a map presence (they are visible to users).
  const titleRows = await sql`
    SELECT DISTINCT title_qid FROM locations
    WHERE status = 'published' AND title_qid IS NOT NULL
  `;
  const qids = titleRows.map((r) => r.title_qid);
  console.log(`[facts] enriching ${qids.length} titles with locations…`);

  const typeByProp = {
    P840: "setIn",
    P58: "screenwriter",
    P344: "cinematography",
    P1040: "editing",
  };
  const capByType = { setIn: 4, screenwriter: 3, cinematography: 2, editing: 2 };
  const perFilm = new Map(); // qid -> { type: Set(names) }
  const chunkSize = 200;
  const chunks = [];
  for (let i = 0; i < qids.length; i += chunkSize) chunks.push(qids.slice(i, i + chunkSize));
  let done = 0;
  let failed = 0;
  for (const chunk of chunks) {
    try {
      const data = await sparql(
        `
        SELECT ?film ?prop ?valLabel WHERE {
          VALUES ?film { ${chunk.map((q) => `wd:${q}`).join(" ")} }
          VALUES ?prop { wdt:P840 wdt:P58 wdt:P344 wdt:P1040 }
          ?film ?prop ?val.
          SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
        }
      `,
        { retries: 2, timeoutMs: 45_000 },
      );
      for (const b of data.results.bindings) {
        const qid = qidOf(b.film?.value);
        const prop = qidOf(b.prop?.value);
        const type = typeByProp[prop];
        const label = b.valLabel?.value;
        if (!qid || !type || !label || isQidLabel(label)) continue;
        let entry = perFilm.get(qid);
        if (!entry) perFilm.set(qid, (entry = {}));
        let set = entry[type];
        if (!set) entry[type] = set = new Set();
        const cap = capByType[type] || 2;
        if (set.size < cap + 2) set.add(label);
      }
    } catch (err) {
      failed++;
      console.warn(`  facts chunk failed (${err.message}); skipped`);
    }
    done++;
    if (done % 20 === 0) console.log(`  facts chunks ${done} / ${chunks.length}`);
    await sleep(120);
  }
  console.log(`[facts] chunks done: ${done}, failed: ${failed}`);

  const additions = new Map();
  for (const [qid, entry] of perFilm) {
    const list = [];
    for (const [type, set] of Object.entries(entry)) {
      const names = [...set].slice(0, capByType[type] || 2);
      if (names.length) list.push({ t: type, names });
    }
    if (list.length) additions.set(qid, list);
  }
  console.log(`[facts] ${additions.size} titles get new facts`);

  const updateQids = [...additions.keys()];
  console.log(`[facts] ${qids.length} titles have new facts; loading current facts…`);
  const updateChunks = [];
  for (let i = 0; i < updateQids.length; i += 400) updateChunks.push(updateQids.slice(i, i + 400));
  let updated = 0;
  for (const chunk of updateChunks) {
    const rows = await sql`
      SELECT qid, facts FROM titles WHERE qid = ANY(${chunk})
    `;
    const updates = [];
    for (const row of rows) {
      const current = Array.isArray(row.facts) ? row.facts : [];
      const existingTypes = new Set(current.map((f) => f?.t));
      const fresh = (additions.get(row.qid) || []).filter((f) => !existingTypes.has(f.t));
      if (!fresh.length) continue;
      updates.push({ qid: row.qid, facts: JSON.stringify([...current, ...fresh]) });
    }
    if (!updates.length) continue;
    await sql`
      UPDATE titles AS t
      SET facts = v.facts::jsonb
      FROM (VALUES ${sql(updates.map((u) => [u.qid, u.facts]))}) AS v(qid, facts)
      WHERE t.qid = v.qid
    `;
    updated += updates.length;
  }
  console.log(`[facts] updated ${updated} titles`);
  return updated;
}

/* ------------------------------- stage: titles ------------------------------- */

const FILM_TYPES = ["wd:Q11424", "wd:Q5398426"]; // film, television series

async function sparqlTopTitles(typeQid, minSitelinks, kind, limit) {
  const data = await sparql(
    `
    SELECT ?item ?itemLabel ?n WHERE {
      ?item wdt:P31/wdt:P279* ${typeQid}; wikibase:sitelinks ?n.
      FILTER(?n >= ${minSitelinks})
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } ORDER BY DESC(?n) LIMIT ${limit}
  `,
    { retries: 3, timeoutMs: 240_000 },
  );
  return data.results.bindings
    .map((b) => ({
      qid: qidOf(b.item?.value),
      title: b.itemLabel?.value || "",
      sitelinks: Number(b.n?.value || 0),
      kind,
    }))
    .filter((r) => r.qid && r.title && !isQidLabel(r.title));
}

async function wbgetentities(ids, props = "labels|claims|sitelinks") {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const url =
      "https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&formatversion=2" +
      `&ids=${batch.join("|")}&props=${props}&languages=en&sitefilter=enwiki`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`wbgetentities ${res.status}`);
        const data = await res.json();
        Object.assign(out, data.entities || {});
        break;
      } catch (err) {
        if (attempt === 3) console.warn(`  wbgetentities batch failed: ${err.message}`);
        await sleep(1500 * attempt);
      }
    }
  }
  return out;
}

function timeYear(claim) {
  const time = claim?.mainsnak?.datavalue?.value?.time;
  const m = String(time || "").match(/[+-](\d{4})/);
  return m ? Number(m[1]) : undefined;
}

function claimEntities(claims, prop) {
  const out = [];
  for (const c of claims[prop] || []) {
    const id = c?.mainsnak?.datavalue?.value?.id;
    if (id) out.push(id);
  }
  return [...new Set(out)];
}

function claimQuantity(claims, prop) {
  for (const c of claims[prop] || []) {
    const amount = c?.mainsnak?.datavalue?.value?.amount;
    const n = Number(String(amount || "").replace("+", ""));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function buildFactsFromClaims(claims, labelOf, kind) {
  const names = (prop, cap) =>
    claimEntities(claims, prop)
      .map((id) => labelOf.get(id))
      .filter((n) => n && !isQidLabel(n))
      .slice(0, cap);
  const facts = [];
  const add = (t, list) => {
    if (list.length) facts.push({ t, names: list });
  };
  add("director", names("P57", 3));
  add("cast", names("P161", 8));
  add("genre", names("P136", 4).map((g) => g.toLowerCase()));
  add("screenwriter", names("P58", 3));
  add("composer", names("P86", 3));
  add("cinematography", names("P344", 2));
  add("editing", names("P1040", 2));
  add("production", names("P272", 3));
  if (kind === "series") add("network", names("P449", 3));
  add("language", names("P364", 2));
  add("country", names("P495", 2));
  add("basedOn", names("P144", 2));
  add("setIn", names("P840", 4));

  const runtime = claimQuantity(claims, "P2047");
  if (runtime && runtime > 0) facts.push({ t: "runtime", minutes: Math.round(runtime) });

  const awards = (claims.P166 || []).length;
  if (awards > 0) facts.push({ t: "awards", count: awards, top: "" });
  const noms = (claims.P1411 || []).length;
  if (noms > 0) facts.push({ t: "nominations", count: noms });

  if (kind === "series") {
    const episodes = claimQuantity(claims, "P1113");
    const seasons = Number((claims.P2437 || [])[0]?.mainsnak?.datavalue?.value?.amount || 0) || 0;
    if (episodes || seasons) {
      facts.push({ t: "seriesSize", seasons, episodes: Math.round(episodes || 0) });
    }
    const start = timeYear((claims.P580 || [])[0]);
    const end = timeYear((claims.P582 || [])[0]);
    if (start && end) facts.push({ t: "run", start, end });
    else if (start) facts.push({ t: "runSince", start });
  }
  return facts;
}

async function enwikiPageImages(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const url =
      "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2" +
      "&prop=pageimages&piprop=name&pilicense=any&redirects=1&titles=" +
      encodeURIComponent(batch.join("|"));
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) continue;
      const data = await res.json();
      for (const p of data.query?.pages || []) {
        if (p.pageimage) out.set(p.title, p.pageimage);
      }
      for (const n of data.query?.normalized || []) {
        if (out.has(n.to) && !out.has(n.from)) out.set(n.from, out.get(n.to));
      }
    } catch {
      /* ignore */
    }
    await sleep(150);
  }
  return out;
}

function wikidataYearFromClaims(claims) {
  const years = (claims.P577 || []).map(timeYear).filter(Boolean);
  // An item can have several release dates (premiere, country releases): use the earliest.
  return years.length ? Math.min(...years) : undefined;
}

function normalizeSearch(title, original) {
  return [title, original]
    .filter(Boolean)
    .join(" ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

async function stageTitles(minSitelinks = 20, perKindLimit = 8000) {
  console.log(`[titles] finding well-known films/series (sitelinks >= ${minSitelinks})…`);
  const films = await sparqlTopTitles("wd:Q11424", minSitelinks, "movie", perKindLimit);
  const series = await sparqlTopTitles("wd:Q5398426", minSitelinks, "series", perKindLimit);
  const all = new Map();
  for (const row of series) all.set(row.qid, row);
  for (const row of films) if (!all.has(row.qid)) all.set(row.qid, row);
  console.log(`[titles] Wikidata candidates: films ${films.length}, series ${series.length}`);

  const haveRows = await sql`SELECT qid FROM titles`;
  const have = new Set(haveRows.map((r) => r.qid));
  const missing = [...all.values()].filter((r) => !have.has(r.qid));
  console.log(`[titles] missing from catalogue: ${missing.length}`);
  if (!missing.length) return 0;

  const entities = await wbgetentities(
    missing.map((m) => m.qid),
    "labels|claims|sitelinks",
  );

  // Collect labels for all entity values used in facts.
  const labelIds = new Set();
  for (const e of Object.values(entities)) {
    const claims = e.claims || {};
    for (const prop of [
      "P57",
      "P161",
      "P136",
      "P58",
      "P86",
      "P344",
      "P1040",
      "P272",
      "P449",
      "P364",
      "P495",
      "P144",
      "P840",
    ]) {
      for (const id of claimEntities(claims, prop)) labelIds.add(id);
    }
  }
  console.log(`[titles] resolving ${labelIds.size} entity labels…`);
  const labelEntities = await wbgetentities([...labelIds], "labels");
  const labelOf = new Map();
  for (const [id, e] of Object.entries(labelEntities)) {
    const label = e.labels?.en?.value;
    if (label) labelOf.set(id, label);
  }

  // English Wikipedia titles → poster file names via pageimages.
  const enwikiTitles = [];
  const enwikiTitleByQid = new Map();
  for (const [qid, e] of Object.entries(entities)) {
    const t = e.sitelinks?.enwiki?.title;
    if (t) {
      enwikiTitles.push(t);
      enwikiTitleByQid.set(qid, t);
    }
  }
  console.log(`[titles] fetching poster images for ${enwikiTitles.length} Wikipedia pages…`);
  const pageImages = await enwikiPageImages(enwikiTitles);

  const rows = [];
  for (const item of missing) {
    const e = entities[item.qid];
    if (!e || e.missing) continue;
    const claims = e.claims || {};
    const title = e.labels?.en?.value || item.title;
    if (!title) continue;
    const year = wikidataYearFromClaims(claims);
    const countryId = claimEntities(claims, "P495")[0];
    const country = countryId ? labelOf.get(countryId) || null : null;
    const enTitle = enwikiTitleByQid.get(item.qid);
    const posterFile = (enTitle && pageImages.get(enTitle)) || null;
    const facts = buildFactsFromClaims(claims, labelOf, item.kind);
    rows.push({
      qid: item.qid,
      title,
      original_title: null,
      kind: item.kind,
      year: year ?? null,
      country,
      poster_file: posterFile,
      poster_credit: posterFile ? "Wikimedia Commons" : null,
      sitelinks: item.sitelinks,
      search_text: normalizeSearch(title, ""),
      facts: facts.length ? facts : null,
    });
  }
  console.log(`[titles] inserting ${rows.length} new titles…`);
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);
    await sql`
      INSERT INTO titles ${sql(batch, [
        "qid",
        "title",
        "original_title",
        "kind",
        "year",
        "country",
        "poster_file",
        "poster_credit",
        "sitelinks",
        "search_text",
        "facts",
      ])}
      ON CONFLICT (qid) DO NOTHING
    `;
  }
  console.log(`[titles] added ${rows.length} titles`);
  return rows.length;
}

/** Backfill missing poster files from English Wikipedia page images. */
async function stagePosters(limit = 15000) {
  const rows = await sql`
    SELECT qid, title FROM titles
    WHERE COALESCE(poster_file, '') = '' AND sitelinks >= 20
    ORDER BY sitelinks DESC LIMIT ${limit}
  `;
  if (!rows.length) {
    console.log("[posters] nothing to backfill");
    return 0;
  }
  console.log(`[posters] looking up Wikipedia images for ${rows.length} titles…`);
  const entities = await wbgetentities(rows.map((r) => r.qid), "sitelinks");
  const pairs = [];
  for (const row of rows) {
    const enTitle = entities[row.qid]?.sitelinks?.enwiki?.title;
    if (enTitle) pairs.push({ qid: row.qid, enTitle });
  }
  const images = await enwikiPageImages(pairs.map((p) => p.enTitle));
  const updates = [];
  for (const p of pairs) {
    const file = images.get(p.enTitle);
    if (file) updates.push([p.qid, file]);
  }
  for (let i = 0; i < updates.length; i += 400) {
    const chunk = updates.slice(i, i + 400);
    const qids = chunk.map((u) => u[0]);
    const files = chunk.map((u) => u[1]);
    await sql`
      UPDATE titles AS t
      SET poster_file = v.file, poster_credit = COALESCE(t.poster_credit, 'Wikimedia Commons')
      FROM UNNEST(${qids}::text[], ${files}::text[]) AS v(qid, file)
      WHERE t.qid = v.qid AND COALESCE(t.poster_file, '') = ''
    `;
  }
  console.log(`[posters] updated ${updates.length} titles`);
  return updates.length;
}

/** Add a Commons photo (Wikidata P18) to locations that have none. */
async function stageLocationPhotos(limitTitles = 2000) {
  const titleRows = await sql`
    SELECT t.qid, t.sitelinks, count(*)::int AS missing
    FROM locations l JOIN titles t ON t.qid = l.title_qid
    WHERE coalesce(l.image_url, '') = '' AND l.status = 'published'
    GROUP BY t.qid, t.sitelinks
    ORDER BY t.sitelinks DESC
    LIMIT ${limitTitles}
  `;
  if (!titleRows.length) {
    console.log("[location-photos] nothing to fill");
    return 0;
  }
  console.log(`[location-photos] checking ${titleRows.length} popular titles for place photos…`);
  const photosByFilm = new Map();
  const locIds = new Set();
  for (let i = 0; i < titleRows.length; i += 150) {
    const chunk = titleRows.slice(i, i + 150);
    const values = chunk.map((r) => `wd:${r.qid}`).join(" ");
    try {
      const data = await sparql(
        `SELECT ?film ?loc ?coord ?img WHERE {
          VALUES ?film { ${values} }
          ?film wdt:P915 ?loc.
          ?loc wdt:P625 ?coord; wdt:P18 ?img.
        }`,
        { retries: 2, timeoutMs: 60_000 },
      );
      for (const b of data.results.bindings) {
        const filmQid = qidOf(b.film?.value);
        const locQid = qidOf(b.loc?.value);
        const point = parsePoint(b.coord?.value);
        const rawFile = String(b.img?.value || "").split("/").pop();
        if (!filmQid || !locQid || !point || !rawFile) continue;
        let file = rawFile;
        try {
          file = decodeURIComponent(rawFile);
        } catch {
          /* keep as-is */
        }
        if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
        locIds.add(locQid);
        let list = photosByFilm.get(filmQid);
        if (!list) photosByFilm.set(filmQid, (list = []));
        list.push({ locQid, point, file });
      }
    } catch (err) {
      console.warn(`  location-photos chunk failed (${err.message}); skipped`);
    }
    await sleep(120);
  }
  console.log(`[location-photos] P18 photos found for ${photosByFilm.size} titles; resolving place labels…`);
  const labels = await fetchLabels([...locIds]);

  const qids = [...photosByFilm.keys()];
  const existing = [];
  for (let i = 0; i < qids.length; i += 500) {
    const batch = qids.slice(i, i + 500);
    const rows = await sql`
      SELECT id, title_qid, name, lat, lng FROM locations
      WHERE title_qid = ANY(${batch}) AND coalesce(image_url, '') = ''
    `;
    existing.push(...rows);
  }
  const byFilm = new Map();
  for (const row of existing) {
    let list = byFilm.get(row.title_qid);
    if (!list) byFilm.set(row.title_qid, (list = []));
    list.push(row);
  }
  const updates = [];
  for (const [filmQid, locs] of byFilm) {
    const photos = photosByFilm.get(filmQid) || [];
    for (const loc of locs) {
      const nameKey = String(loc.name || "").toLowerCase();
      const match = photos.find((p) => {
        const label = (labels.get(p.locQid) || "").toLowerCase();
        return (label && label === nameKey) || haversineMeters(loc.lat, loc.lng, p.point.lat, p.point.lng) < 400;
      });
      if (!match) continue;
      updates.push([loc.id, match.file]);
    }
  }
  for (let i = 0; i < updates.length; i += 400) {
    const chunk = updates.slice(i, i + 400);
    await sql`
      UPDATE locations AS l
      SET image_url = 'https://en.wikipedia.org/wiki/Special:FilePath/' || v.file || '?width=800',
          image_credit = COALESCE(NULLIF(l.image_credit, ''), 'Wikimedia Commons')
      FROM (VALUES ${sql(chunk.map(([id, file]) => [id, encodeURIComponent(file.replace(/ /g, "_"))]))}) AS v(id, file)
      WHERE l.id = v.id AND coalesce(l.image_url, '') = ''
    `;
  }
  console.log(`[location-photos] updated ${updates.length} locations with a photo`);
  return updates.length;
}

/** Add a first set of facts (cast, genre, runtime, awards…) to popular titles that have none. */
async function stageFactsExtra(limit = 2000) {
  const rows = await sql`
    SELECT qid, kind FROM titles
    WHERE (facts IS NULL OR jsonb_array_length(facts) = 0)
      AND (sitelinks >= 10 OR EXISTS (SELECT 1 FROM locations l WHERE l.title_qid = titles.qid))
    ORDER BY sitelinks DESC
    LIMIT ${limit}
  `;
  if (!rows.length) {
    console.log("[facts-extra] nothing to fill");
    return 0;
  }
  console.log(`[facts-extra] building facts for ${rows.length} titles…`);
  const kindByQid = new Map(rows.map((r) => [r.qid, r.kind]));
  const entities = await wbgetentities(
    rows.map((r) => r.qid),
    "claims",
  );
  const labelIds = new Set();
  const props = [
    "P57", "P161", "P136", "P58", "P86", "P344", "P1040", "P272", "P449", "P364", "P495", "P144", "P840",
  ];
  for (const e of Object.values(entities)) {
    const claims = e.claims || {};
    for (const prop of props) for (const id of claimEntities(claims, prop)) labelIds.add(id);
  }
  console.log(`[facts-extra] resolving ${labelIds.size} entity labels…`);
  const labelEntities = await wbgetentities([...labelIds], "labels");
  const labelOf = new Map();
  for (const [id, e] of Object.entries(labelEntities)) {
    const label = e.labels?.en?.value;
    if (label) labelOf.set(id, label);
  }
  const updates = [];
  for (const row of rows) {
    const e = entities[row.qid];
    if (!e || e.missing) continue;
    const facts = buildFactsFromClaims(e.claims || {}, labelOf, kindByQid.get(row.qid));
    if (facts.length) updates.push([row.qid, JSON.stringify(facts)]);
  }
  for (let i = 0; i < updates.length; i += 400) {
    const chunk = updates.slice(i, i + 400);
    await sql`
      UPDATE titles AS t
      SET facts = v.facts::jsonb
      FROM (VALUES ${sql(chunk)}) AS v(qid, facts)
      WHERE t.qid = v.qid AND (t.facts IS NULL OR jsonb_array_length(t.facts) = 0)
    `;
  }
  console.log(`[facts-extra] updated ${updates.length} titles`);
  return updates.length;
}

/* ---------------------------------- main ------------------------------------- */

const stage = (process.argv[2] || "all").toLowerCase();
try {
  // New titles first, so their filming locations can be added in the same run.
  if (stage === "titles" || stage === "all") await stageTitles();
  if (stage === "locations" || stage === "all") await stageLocations();
  if (stage === "facts" || stage === "all") await stageFacts();
  if (stage === "facts-extra" || stage === "all") await stageFactsExtra();
  if (stage === "posters" || stage === "all") await stagePosters();
  if (stage === "location-photos" || stage === "all") {
    const arg = Number(process.argv[3]);
    await stageLocationPhotos(Number.isFinite(arg) && arg > 0 ? Math.floor(arg) : 2000);
  }
  console.log("Done.");
} catch (err) {
  console.error("Enrichment failed:", err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
