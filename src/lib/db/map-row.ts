import type { FilmLocation, LocationKind, LocationStatus } from "@/lib/types";
import type { locations } from "./schema";

type LocationRow = typeof locations.$inferSelect;

function parseJsonArray(value: string | null | undefined): string[] | undefined {
  if (!value?.trim()) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const urls = parsed.filter(
      (x): x is string => typeof x === "string" && Boolean(x.trim()),
    );
    return urls.length ? urls : undefined;
  } catch {
    return undefined;
  }
}

export function rowToFilmLocation(row: LocationRow): FilmLocation {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    kind: row.kind as LocationKind,
    year: row.year ?? undefined,
    lat: row.lat,
    lng: row.lng,
    country: row.country,
    summary: row.summary ?? "",
    imageUrl: row.imageUrl ?? "",
    imageCredit: row.imageCredit ?? undefined,
    imageLicence: row.imageLicence ?? undefined,
    posterUrl: row.posterUrl ?? undefined,
    posterCredit: row.posterCredit ?? undefined,
    posterLicence: row.posterLicence ?? undefined,
    wikipediaUrls: parseJsonArray(row.wikipediaUrls),
    sourceUrls: parseJsonArray(row.sourceUrls),
    status: row.status as LocationStatus,
    titleQid: row.titleQid ?? undefined,
    submittedBy: row.submittedBy ?? undefined,
    submittedByEmail: row.submittedByEmail ?? undefined,
  };
}

export function filmLocationToRow(loc: FilmLocation) {
  return {
    id: loc.id,
    name: loc.name,
    title: loc.title,
    kind: loc.kind,
    year: loc.year ?? null,
    lat: loc.lat,
    lng: loc.lng,
    country: loc.country,
    summary: loc.summary ?? "",
    imageUrl: loc.imageUrl ?? "",
    imageCredit: loc.imageCredit ?? null,
    imageLicence: loc.imageLicence ?? null,
    posterUrl: loc.posterUrl ?? null,
    posterCredit: loc.posterCredit ?? null,
    posterLicence: loc.posterLicence ?? null,
    wikipediaUrls: loc.wikipediaUrls?.length
      ? JSON.stringify(loc.wikipediaUrls)
      : loc.wikipediaUrl
        ? JSON.stringify([loc.wikipediaUrl])
        : null,
    sourceUrls: loc.sourceUrls?.length
      ? JSON.stringify(loc.sourceUrls)
      : loc.sourceUrl
        ? JSON.stringify([loc.sourceUrl])
        : null,
    status: loc.status,
    titleQid: loc.titleQid ?? null,
    submittedBy: loc.submittedBy ?? null,
    submittedByEmail: loc.submittedByEmail ?? null,
    updatedAt: new Date(),
  };
}
