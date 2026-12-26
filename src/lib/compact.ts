import type { FilmLocation } from "./types";

/**
 * Compact wire format for the map: one row per location, repeated strings
 * moved into lookup tables, Wikimedia file URLs reduced to file names.
 * Summaries, credits and licences are left out and fetched per location.
 */
export type CompactPayload = {
  v: 1;
  count: number;
  strings: string[];
  /** [id, nameIdx, titleIdx, kind (0 movie, 1 series), year (0 = unknown), lat, lng, countryIdx, image, poster] */
  rows: [string, number, number, 0 | 1, number, number, number, number, string, string][];
};

const COMMONS = "https://commons.wikimedia.org/wiki/Special:FilePath/";
const WIKI = "https://en.wikipedia.org/wiki/Special:FilePath/";

function packUrl(url: string | undefined): string {
  const value = url?.trim() ?? "";
  if (value.startsWith(WIKI)) return `~${value.slice(WIKI.length)}`;
  if (value.startsWith(COMMONS)) return `~c:${value.slice(COMMONS.length)}`;
  return value;
}

function unpackUrl(value: string): string {
  if (value.startsWith("~c:")) return COMMONS + value.slice(3);
  return value.startsWith("~") ? WIKI + value.slice(1) : value;
}

export function encodeCompact(locations: FilmLocation[]): CompactPayload {
  const strings: string[] = [];
  const index = new Map<string, number>();
  const intern = (s: string) => {
    let i = index.get(s);
    if (i === undefined) {
      i = strings.length;
      strings.push(s);
      index.set(s, i);
    }
    return i;
  };
  const rows: CompactPayload["rows"] = locations.map((loc) => [
    loc.id,
    intern(loc.name ?? ""),
    intern(loc.title ?? ""),
    loc.kind === "series" ? 1 : 0,
    loc.year ?? 0,
    Math.round(loc.lat * 1e5) / 1e5,
    Math.round(loc.lng * 1e5) / 1e5,
    intern(loc.country ?? ""),
    packUrl(loc.imageUrl),
    packUrl(loc.posterUrl),
  ]);
  return { v: 1, count: rows.length, strings, rows };
}

export function decodeCompact(payload: CompactPayload): FilmLocation[] {
  const s = payload.strings;
  return payload.rows.map(([id, name, title, kind, year, lat, lng, country, image, poster]) => ({
    id,
    name: s[name],
    title: s[title],
    kind: kind === 1 ? "series" : "movie",
    year: year || undefined,
    lat,
    lng,
    country: s[country],
    summary: "",
    imageUrl: unpackUrl(image),
    posterUrl: unpackUrl(poster),
    status: "published",
  }));
}
