import type { FilmLocation } from "./types";

export type MediaFilter = "all" | "missing-photo" | "missing-poster" | "complete";

export function hasLocationPhoto(loc: FilmLocation): boolean {
  return Boolean(loc.imageUrl?.trim());
}

export function hasPoster(loc: FilmLocation): boolean {
  return Boolean(loc.posterUrl?.trim());
}

export function hasCompleteMedia(loc: FilmLocation): boolean {
  return hasLocationPhoto(loc) && hasPoster(loc);
}

export function matchesMediaFilter(loc: FilmLocation, filter: MediaFilter): boolean {
  switch (filter) {
    case "missing-photo":
      return !hasLocationPhoto(loc);
    case "missing-poster":
      return !hasPoster(loc);
    case "complete":
      return hasCompleteMedia(loc);
    default:
      return true;
  }
}

export function mediaBadges(loc: FilmLocation): { key: string; label: string }[] {
  const badges: { key: string; label: string }[] = [];
  if (!hasLocationPhoto(loc)) badges.push({ key: "no-photo", label: "No photo" });
  if (!hasPoster(loc)) badges.push({ key: "no-poster", label: "No poster" });
  return badges;
}

export const MEDIA_FILTER_OPTIONS: { value: MediaFilter; label: string }[] = [
  { value: "all", label: "All media" },
  { value: "missing-photo", label: "Missing photo" },
  { value: "missing-poster", label: "Missing poster" },
  { value: "complete", label: "Complete media" },
];

/**
 * Requests a smaller rendition of Wikimedia Commons `Special:FilePath` images
 * (they accept a `width` query parameter). Other URLs are returned unchanged.
 */
export function sizedImage(url: string | undefined | null, width: number): string {
  const value = url?.trim() ?? "";
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (
      parsed.hostname.endsWith("wikimedia.org") &&
      parsed.pathname.includes("Special:FilePath")
    ) {
      parsed.searchParams.set("width", String(width));
      return parsed.toString();
    }
  } catch {
    return value;
  }
  return value;
}
