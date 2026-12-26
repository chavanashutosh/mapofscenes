import { and, asc, count, desc, eq, getTableColumns, inArray, isNotNull, sql } from "drizzle-orm";
import { getCached } from "./cache";
import { getDb } from "./db/client";
import { getLocationsForTitle } from "./locations";
import { locations, titles } from "./db/schema";
import type { FilmLocation, LocationKind } from "./types";

// English Wikipedia resolves both its own (non-free) poster files and files shared
// from Wikimedia Commons. Commons alone returns 404 for most modern film posters.
const POSTER_BASE = "https://en.wikipedia.org/wiki/Special:FilePath/";

/** Template-based fact, rendered via messages Title.fact.* (data only, never free text). */
export type TitleFact =
  | { t: "locations"; count: number; countries: number; country?: string }
  | { t: "shared"; place: string; example: string; others: number }
  | { t: "studio"; place: string }
  | { t: "director" | "cast" | "composer" | "basedOn" | "language" | "country"; names: string[] }
  | { t: "awards"; count: number; top: string }
  | { t: "nominations"; count: number }
  | { t: "boxOffice" | "budget"; amount: number; currency: string }
  | { t: "runtime"; minutes: number }
  | { t: "yearPeers"; year: number; count: number }
  | { t: "pins"; count: number }
  | { t: "filmedIn"; names: string[]; more?: number }
  | { t: "standIn"; place: string; as: string }
  | { t: "seriesSize"; seasons: number; episodes: number }
  | { t: "run"; start: number; end: number }
  | { t: "runSince"; start: number }
  | { t: "creator" | "network" | "genre" | "production" | "screenwriter" | "cinematography" | "editing" | "setIn"; names: string[] };

export type TitleEntry = {
  qid: string;
  title: string;
  originalTitle?: string;
  kind: LocationKind;
  year?: number;
  country?: string;
  posterUrl?: string;
  posterCredit?: string;
  facts?: TitleFact[];
  locationCount: number;
};

export function normalizeTitle(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function posterUrlFromFile(file: string | null | undefined): string | undefined {
  if (!file?.trim()) return undefined;
  return POSTER_BASE + encodeURIComponent(file.replace(/ /g, "_"));
}

async function locationCountsByQid(qids: string[]): Promise<Map<string, number>> {
  if (!qids.length) return new Map();
  const db = getDb();
  const rows = await db
    .select({
      qid: locations.titleQid,
      n: count(),
    })
    .from(locations)
    .where(
      and(eq(locations.status, "published"), inArray(locations.titleQid, qids)),
    )
    .groupBy(locations.titleQid);
  return new Map(
    rows
      .filter((r) => r.qid)
      .map((r) => [r.qid as string, Number(r.n)]),
  );
}

type TitleRowLite = Omit<typeof titles.$inferSelect, "facts"> & { facts?: unknown[] | null };

function toEntry(
  row: TitleRowLite,
  locationCount: number,
): TitleEntry {
  return {
    qid: row.qid,
    title: row.title,
    originalTitle: row.originalTitle || undefined,
    kind: row.kind as LocationKind,
    year: row.year ?? undefined,
    country: row.country || undefined,
    posterUrl: posterUrlFromFile(row.posterFile),
    posterCredit: row.posterCredit || undefined,
    facts: Array.isArray(row.facts) ? (row.facts as TitleFact[]) : undefined,
    locationCount,
  };
}

export async function searchTitles(query: string, limit = 8): Promise<TitleEntry[]> {
  const q = normalizeTitle(query);
  if (!q) return [];
  const db = getDb();
  const escaped = q.replace(/[%_]/g, "\\$&");
  const prefix = `${escaped}%`;
  const contains = `%${escaped}%`;
  // Prefer prefix matches (btree-friendly); fall back to contains via trigram.
  // Skip the facts JSON in search results to keep the payload small.
  const { facts: _facts, ...liteColumns } = getTableColumns(titles);
  void _facts;
  const rows = await db
    .select(liteColumns)
    .from(titles)
    .where(
      sql`(
        ${titles.searchText} LIKE ${prefix} ESCAPE '\\'
        OR ${titles.searchText} ILIKE ${contains} ESCAPE '\\'
      )`,
    )
    .orderBy(desc(titles.sitelinks), asc(titles.title))
    .limit(Math.min(Math.max(limit, 1), 25) * 4);

  // Prefer exact / prefix matches, then titles that already have locations.
  const qids = rows.map((r) => r.qid);
  const counts = await locationCountsByQid(qids);

  const scored = rows.map((row) => {
    const n = row.searchText;
    const t = normalizeTitle(row.title);
    const tier = t === q ? 0 : t.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
    const located = counts.get(row.qid) ?? 0;
    const score = tier * 1e6 - (located > 0 ? 5e5 : 0) - Math.min(row.sitelinks, 4e5);
    return { row, score, located };
  });
  scored.sort((a, b) => a.score - b.score || a.row.title.length - b.row.title.length);
  return scored.slice(0, limit).map((x) => toEntry(x.row, x.located));
}

export async function getTitle(
  qid: string,
): Promise<{ title: TitleEntry; locations: FilmLocation[] } | null> {
  const db = getDb();
  const [row] = await db.select().from(titles).where(eq(titles.qid, qid)).limit(1);
  if (!row) return null;
  const locs = await getLocationsForTitle(qid);
  return { title: toEntry(row, locs.length), locations: locs };
}

export async function getCatalogueStats(): Promise<{ titles: number; located: number }> {
  // These counts scan the whole catalogue; cache them for 5 minutes.
  return getCached("catalogue-stats", 300_000, async () => {
    const db = getDb();
    const [titleCount] = await db.select({ n: count() }).from(titles);
    const [located] = await db
      .select({ n: sql<number>`COUNT(DISTINCT ${locations.titleQid})` })
      .from(locations)
      .where(and(eq(locations.status, "published"), isNotNull(locations.titleQid)));
    return {
      titles: Number(titleCount?.n ?? 0),
      located: Number(located?.n ?? 0),
    };
  });
}
