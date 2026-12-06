import type { FilmLocation } from "./types";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isWikipediaUrl(value: string): boolean {
  if (!isHttpUrl(value)) return false;
  try {
    return new URL(value).hostname.toLowerCase().includes("wikipedia.org");
  } catch {
    return false;
  }
}

export function normalizeLinkList(
  value: string | string[] | undefined | null,
): string[] {
  if (value == null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function getWikipediaUrls(
  loc: Pick<FilmLocation, "wikipediaUrls" | "wikipediaUrl">,
): string[] {
  return normalizeLinkList([
    ...(loc.wikipediaUrls ?? []),
    ...(loc.wikipediaUrl ? [loc.wikipediaUrl] : []),
  ]);
}

export function getSourceUrls(
  loc: Pick<FilmLocation, "sourceUrls" | "sourceUrl">,
): string[] {
  return normalizeLinkList([
    ...(loc.sourceUrls ?? []),
    ...(loc.sourceUrl ? [loc.sourceUrl] : []),
  ]);
}
