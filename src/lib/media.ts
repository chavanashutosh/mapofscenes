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

export function mediaBadges(loc: FilmLocation): { key: string; labelKey: string }[] {
  const badges: { key: string; labelKey: string }[] = [];
  if (!hasLocationPhoto(loc)) badges.push({ key: "no-photo", labelKey: "badgeNoPhoto" });
  if (!hasPoster(loc)) badges.push({ key: "no-poster", labelKey: "badgeNoPoster" });
  return badges;
}

export const MEDIA_FILTER_OPTIONS: { value: MediaFilter; labelKey: string }[] = [
  { value: "all", labelKey: "mediaAll" },
  { value: "missing-photo", labelKey: "mediaMissingPhoto" },
  { value: "missing-poster", labelKey: "mediaMissingPoster" },
  { value: "complete", labelKey: "mediaComplete" },
];

/**
 * Requests a smaller rendition of Wikimedia `Special:FilePath` images
 * (Commons and Wikipedia accept a `width` query parameter). Other URLs are returned unchanged.
 */
export function sizedImage(url: string | undefined | null, width: number): string {
  const value = url?.trim() ?? "";
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (
      (parsed.hostname.endsWith("wikimedia.org") || parsed.hostname.endsWith("wikipedia.org")) &&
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
