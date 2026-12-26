import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

/** Rows per sitemap file. 10k x 7 hreflang links stays far below the 50k URL / 50 MB limits. */
export const SITEMAP_CHUNK = 10_000;

export type SeoTitle = {
  qid: string;
  title: string;
  year: number | null;
  kind: "movie" | "series";
  locationCount: number;
  countryCount: number;
  places: string[];
};

export type SeoSummary = {
  locations: number;
  titles: number;
  countries: number;
};

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Real totals for the home page / llms.txt copy (published locations only). */
export function getSeoSummary(): Promise<SeoSummary> {
  return cached("summary", async () => {
    const db = getDb();
    const rows = await db.execute<{ locations: number; titles: number; countries: number }>(sql`
      SELECT COUNT(*)::int AS locations,
             COUNT(DISTINCT title_qid)::int AS titles,
             COUNT(DISTINCT country)::int AS countries
      FROM locations
      WHERE status = 'published'
    `);
    const r = rows[0];
    return {
      locations: Number(r?.locations ?? 0),
      titles: Number(r?.titles ?? 0),
      countries: Number(r?.countries ?? 0),
    };
  });
}

/** Most widely covered titles (Wikipedia sitelinks) that have at least one published pin. */
export function getTopTitles(limit: number): Promise<SeoTitle[]> {
  return cached(`top:${limit}`, async () => {
    const db = getDb();
    const rows = await db.execute<{
      qid: string;
      title: string;
      year: number | null;
      kind: string;
      n: number;
      c: number;
      places: string[] | null;
    }>(sql`
      WITH p AS (
        SELECT title_qid AS qid, COUNT(*)::int AS n, COUNT(DISTINCT country)::int AS c,
               (ARRAY_AGG(DISTINCT name))[1:6] AS places
        FROM locations
        WHERE status = 'published' AND title_qid IS NOT NULL
        GROUP BY title_qid
      )
      SELECT t.qid, t.title, t.year, t.kind, p.n, p.c, p.places
      FROM p JOIN titles t ON t.qid = p.qid
      ORDER BY t.sitelinks DESC, t.title ASC
      LIMIT ${limit}
    `);
    return rows.map((r) => ({
      qid: r.qid,
      title: r.title,
      year: r.year ?? null,
      kind: r.kind === "series" ? ("series" as const) : ("movie" as const),
      locationCount: Number(r.n),
      countryCount: Number(r.c),
      places: r.places ?? [],
    }));
  });
}

async function countRows(query: ReturnType<typeof sql>): Promise<number> {
  const db = getDb();
  const rows = await db.execute<{ n: number }>(query);
  return Number(rows[0]?.n ?? 0);
}

/** Number of sitemap files: location chunks first, then title chunks. */
export async function getSitemapLayout(): Promise<{
  locationChunks: number;
  titleChunks: number;
}> {
  const [locations, titles] = await Promise.all([
    countRows(sql`SELECT COUNT(*)::int AS n FROM locations WHERE status = 'published'`),
    countRows(sql`
      SELECT COUNT(DISTINCT title_qid)::int AS n FROM locations
      WHERE status = 'published' AND title_qid IS NOT NULL
    `),
  ]);
  return {
    locationChunks: Math.max(1, Math.ceil(locations / SITEMAP_CHUNK)),
    titleChunks: Math.ceil(titles / SITEMAP_CHUNK),
  };
}

export async function listLocationSitemapPage(
  page: number,
  pageSize: number,
): Promise<{ id: string; updatedAt: Date }[]> {
  const db = getDb();
  const rows = await db.execute<{ id: string; updated_at: Date }>(sql`
    SELECT id, updated_at FROM locations
    WHERE status = 'published'
    ORDER BY id ASC
    LIMIT ${pageSize} OFFSET ${Math.max(0, page) * pageSize}
  `);
  return rows.map((r) => ({ id: r.id, updatedAt: new Date(r.updated_at) }));
}

/** Titles that have at least one published pin (the only title pages worth indexing). */
export async function listTitleSitemapPage(
  page: number,
  pageSize: number,
): Promise<string[]> {
  const db = getDb();
  const rows = await db.execute<{ qid: string }>(sql`
    SELECT title_qid AS qid FROM locations
    WHERE status = 'published' AND title_qid IS NOT NULL
    GROUP BY title_qid
    ORDER BY title_qid ASC
    LIMIT ${pageSize} OFFSET ${Math.max(0, page) * pageSize}
  `);
  return rows.map((r) => r.qid);
}