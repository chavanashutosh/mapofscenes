/**
 * Export the current Postgres catalogue back into the seed files under data/:
 *   data/titles.json        { v: 1, rows: [[qid, title, originalTitle, kind(0|1), year, country, posterFile, sitelinks, [locationIds]]] }
 *   data/title-extras.json  { v: 1, rows: [[qid, "", posterCredit, posterLicence, facts]] }
 *   data/locations.json     FilmLocation[] (non-studio rows)
 *   data/studio-locations.json  FilmLocation[] (studio rows, refreshed from DB)
 *
 * Existing row order is preserved so the JSON diff stays small; new rows are appended.
 *
 * Usage: node scripts/export-seed-json.mjs
 */
import { readFileSync, writeFileSync } from "fs";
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

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/** Shortest decimal that converts back to the same 32-bit float (Postgres `real`). */
function float4(n) {
  if (n == null) return n;
  const value = Number(n);
  for (let p = 1; p <= 9; p++) {
    const candidate = Number(value.toPrecision(p));
    if (Math.fround(candidate) === Math.fround(value)) return candidate;
  }
  return value;
}

function nonEmpty(s) {
  return typeof s === "string" && s.length > 0 ? s : undefined;
}

function splitCreditLicence(combined) {
  if (!combined) return ["", ""];
  const idx = combined.lastIndexOf(" · ");
  if (idx === -1) return [combined, ""];
  return [combined.slice(0, idx), combined.slice(idx + 3)];
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length) return parsed;
  } catch {
    /* ignore */
  }
  return undefined;
}

const sql = postgres(process.env.DATABASE_URL, { max: 2, idle_timeout: 20 });

async function exportTitles() {
  const file = path.join(root, "data", "titles.json");
  const old = readJson(file, { v: 1, rows: [] });
  const oldOrder = (old.rows ?? []).map((r) => r[0]);

  const linksByQid = new Map();
  const linkRows = await sql`
    SELECT title_qid, array_agg(id ORDER BY id) AS ids
    FROM locations WHERE title_qid IS NOT NULL GROUP BY title_qid
  `;
  for (const row of linkRows) linksByQid.set(row.title_qid, row.ids ?? []);

  const dbRows = await sql`
    SELECT qid, title, original_title, kind, year, country, poster_file, sitelinks
    FROM titles
  `;
  const byQid = new Map();
  for (const r of dbRows) {
    byQid.set(r.qid, [
      r.qid,
      r.title ?? "",
      r.original_title ?? "",
      r.kind === "series" ? 1 : 0,
      r.year ?? null,
      r.country ?? "",
      r.poster_file ?? "",
      r.sitelinks ?? 0,
      linksByQid.get(r.qid) ?? [],
    ]);
  }

  const rows = [];
  const seen = new Set();
  for (const qid of oldOrder) {
    const row = byQid.get(qid);
    if (row) {
      rows.push(row);
      seen.add(qid);
    }
  }
  const added = [...byQid.keys()].filter((qid) => !seen.has(qid)).sort();
  for (const qid of added) rows.push(byQid.get(qid));

  writeFileSync(file, JSON.stringify({ v: 1, rows }));
  console.log(
    `titles.json: ${rows.length} rows (${added.length} new, ${oldOrder.length - (rows.length - added.length)} old rows missing in DB)`,
  );
}

async function exportExtras() {
  const file = path.join(root, "data", "title-extras.json");
  const old = readJson(file, { v: 1, rows: [] });
  const oldOrder = (old.rows ?? []).map((r) => r[0]);

  const dbRows = await sql`
    SELECT qid, poster_file, poster_credit, facts
    FROM titles
    WHERE facts IS NOT NULL
       OR coalesce(poster_file, '') <> ''
       OR poster_credit IS NOT NULL
  `;
  const byQid = new Map();
  for (const r of dbRows) {
    let facts = r.facts;
    if (typeof facts === "string") {
      try {
        facts = JSON.parse(facts);
      } catch {
        facts = null;
      }
    }
    const [credit, licence] = splitCreditLicence(r.poster_credit ?? "");
    // Poster files live in titles.json (column 6). An empty value here avoids
    // re-filling location posters that already exist in locations.json.
    byQid.set(r.qid, [
      r.qid,
      "",
      credit,
      licence,
      Array.isArray(facts) ? facts : null,
    ]);
  }

  const rows = [];
  const seen = new Set();
  for (const qid of oldOrder) {
    const row = byQid.get(qid);
    if (row) {
      rows.push(row);
      seen.add(qid);
    }
  }
  const added = [...byQid.keys()].filter((qid) => !seen.has(qid)).sort();
  for (const qid of added) rows.push(byQid.get(qid));

  writeFileSync(file, JSON.stringify({ v: 1, rows }));
  console.log(
    `title-extras.json: ${rows.length} rows (${added.length} new, ${oldOrder.length - (rows.length - added.length)} old rows missing in DB)`,
  );
}

async function exportLocations() {
  const file = path.join(root, "data", "locations.json");
  const studioFile = path.join(root, "data", "studio-locations.json");
  const studio = readJson(studioFile, []);
  const studioIds = new Set((Array.isArray(studio) ? studio : []).map((l) => l.id));
  const oldStudioOrder = [];
  for (const l of Array.isArray(studio) ? studio : []) {
    if (l && !oldStudioOrder.includes(l.id)) oldStudioOrder.push(l.id);
  }
  const old = readJson(file, []);
  const oldOrder = (Array.isArray(old) ? old : []).map((l) => l.id);

  const dbRows = await sql`
    SELECT id, name, title, kind, year, lat, lng, country, summary,
           image_url, image_credit, image_licence, poster_url, poster_credit,
           poster_licence, wikipedia_urls, source_urls, status, title_qid,
           submitted_by, submitted_by_email
    FROM locations
  `;
  const allById = new Map();
  for (const r of dbRows) {
    const loc = {
      id: r.id,
      name: r.name ?? "",
      title: r.title ?? "",
      kind: r.kind === "series" ? "series" : "movie",
    };
    if (r.year != null) loc.year = r.year;
    loc.lat = float4(r.lat);
    loc.lng = float4(r.lng);
    loc.country = r.country ?? "";
    loc.summary = r.summary ?? "";
    loc.imageUrl = r.image_url ?? "";
    if (nonEmpty(r.image_credit)) loc.imageCredit = r.image_credit;
    if (nonEmpty(r.image_licence)) loc.imageLicence = r.image_licence;
    if (nonEmpty(r.poster_url)) loc.posterUrl = r.poster_url;
    if (nonEmpty(r.poster_credit)) loc.posterCredit = r.poster_credit;
    if (nonEmpty(r.poster_licence)) loc.posterLicence = r.poster_licence;
    const wiki = parseArray(r.wikipedia_urls);
    if (wiki) loc.wikipediaUrls = wiki;
    const sources = parseArray(r.source_urls);
    if (sources) loc.sourceUrls = sources;
    loc.status = r.status ?? "published";
    if (nonEmpty(r.title_qid)) loc.titleQid = r.title_qid;
    if (nonEmpty(r.submitted_by)) loc.submittedBy = r.submitted_by;
    if (nonEmpty(r.submitted_by_email)) loc.submittedByEmail = r.submitted_by_email;
    allById.set(r.id, loc);
  }

  function orderedRows(ids, byId, oldOrder) {
    const result = [];
    const seen = new Set();
    for (const id of oldOrder) {
      const loc = byId.get(id);
      if (loc && ids.has(id)) {
        result.push(loc);
        seen.add(id);
      }
    }
    const added = [...byId.keys()].filter((id) => ids.has(id) && !seen.has(id)).sort();
    for (const id of added) result.push(byId.get(id));
    return { result, added };
  }

  const studioOut = orderedRows(studioIds, allById, oldStudioOrder);
  writeFileSync(studioFile, JSON.stringify(studioOut.result));
  console.log(
    `studio-locations.json: ${studioOut.result.length} rows (${studioOut.added.length} new)`,
  );

  const mainIds = new Set([...allById.keys()].filter((id) => !studioIds.has(id)));
  const mainOut = orderedRows(mainIds, allById, oldOrder);
  writeFileSync(file, JSON.stringify(mainOut.result));
  console.log(
    `locations.json: ${mainOut.result.length} rows (${mainOut.added.length} new, ${oldOrder.length - (mainOut.result.length - mainOut.added.length)} old rows missing in DB)`,
  );
}

/** Compare seed files with Postgres without writing them. */
async function checkSeedSync() {
  const problems = [];
  const [{ n: dbTitles }] = await sql`SELECT count(*)::int AS n FROM titles`;
  const [{ n: dbLocations }] = await sql`SELECT count(*)::int AS n FROM locations`;
  const titlesFile = readJson(path.join(root, "data", "titles.json"), { rows: [] });
  const extrasFile = readJson(path.join(root, "data", "title-extras.json"), { rows: [] });
  const locationsFile = readJson(path.join(root, "data", "locations.json"), []);
  const studioFile = readJson(path.join(root, "data", "studio-locations.json"), []);
  const [{ n: dbExtras }] = await sql`
    SELECT count(*)::int AS n FROM titles
    WHERE facts IS NOT NULL OR coalesce(poster_file, '') <> '' OR poster_credit IS NOT NULL
  `;
  if ((titlesFile.rows?.length ?? 0) !== dbTitles) {
    problems.push(`titles.json has ${titlesFile.rows?.length ?? 0} rows, DB has ${dbTitles}`);
  }
  if ((extrasFile.rows?.length ?? 0) !== dbExtras) {
    problems.push(`title-extras.json has ${extrasFile.rows?.length ?? 0} rows, DB has ${dbExtras}`);
  }
  const fileLocations = (Array.isArray(locationsFile) ? locationsFile.length : 0) + (Array.isArray(studioFile) ? studioFile.length : 0);
  if (fileLocations !== dbLocations) {
    problems.push(`locations.json + studio-locations.json have ${fileLocations} rows, DB has ${dbLocations}`);
  }
  const [{ n: commonsPosters }] = await sql`
    SELECT count(*)::int AS n FROM locations WHERE poster_url LIKE 'https://commons.wikimedia.org/wiki/Special:FilePath/%'
  `;
  if (commonsPosters > 0) {
    problems.push(`${commonsPosters} location poster URLs still use the old Commons base`);
  }
  if (problems.length) {
    for (const p of problems) console.error(`seed check: ${p}`);
    process.exitCode = 1;
  } else {
    console.log(`Seed files match Postgres: ${dbTitles} titles, ${dbExtras} extras, ${dbLocations} locations.`);
  }
}

async function main() {
  try {
    if (process.argv.includes("--check")) {
      await checkSeedSync();
      return;
    }
    await exportTitles();
    await exportExtras();
    await exportLocations();
    console.log("Seed export done.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
