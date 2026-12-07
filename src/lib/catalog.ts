import { normalizeTitle } from "./duplicates";
import type { MediaFilter } from "./media";
import { matchesMediaFilter } from "./media";
import type { SortOption } from "./list-controls";
import type { FilmLocation, LocationKind } from "./types";

export type BrowseMode = "films" | "places";

export type FilmGroup = {
  key: string;
  title: string;
  kind: LocationKind;
  year?: number;
  posterUrl?: string;
  imageUrl: string;
  locations: FilmLocation[];
};

export type PlaceGroup = {
  key: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
  imageUrl: string;
  posterUrl?: string;
  locations: FilmLocation[];
};

export const BROWSE_OPTIONS: { value: BrowseMode; labelKey: string }[] = [
  { value: "films", labelKey: "titles" },
  { value: "places", labelKey: "places" },
];

function compareText(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

export function normalizePlaceName(name: string): string {
  return normalizeTitle(name);
}

export function filmKey(loc: FilmLocation): string {
  return `${normalizeTitle(loc.title)}|${loc.kind}|${loc.year ?? ""}`;
}

export function placeKey(loc: FilmLocation): string {
  return [
    normalizePlaceName(loc.name),
    loc.country.trim().toLowerCase(),
    loc.lat.toFixed(3),
    loc.lng.toFixed(3),
  ].join("|");
}

function pickThumb(locations: FilmLocation[]): {
  imageUrl: string;
  posterUrl?: string;
} {
  const withPoster = locations.find((l) => l.posterUrl?.trim());
  const withPhoto = locations.find((l) => l.imageUrl?.trim());
  const best = withPoster ?? withPhoto ?? locations[0];
  return {
    imageUrl: best?.imageUrl?.trim() || "",
    posterUrl: best?.posterUrl?.trim() || undefined,
  };
}

export function groupByFilm(locations: FilmLocation[]): FilmGroup[] {
  const map = new Map<string, FilmLocation[]>();
  for (const loc of locations) {
    const key = filmKey(loc);
    const list = map.get(key) ?? [];
    list.push(loc);
    map.set(key, list);
  }

  const groups: FilmGroup[] = [];
  for (const [key, locs] of map) {
    const sorted = [...locs].sort(
      (a, b) => compareText(a.name, b.name) || compareText(a.country, b.country),
    );
    const thumb = pickThumb(sorted);
    groups.push({
      key,
      title: sorted[0].title,
      kind: sorted[0].kind,
      year: sorted[0].year,
      posterUrl: thumb.posterUrl,
      imageUrl: thumb.imageUrl,
      locations: sorted,
    });
  }
  return groups;
}

export function groupByPlace(locations: FilmLocation[]): PlaceGroup[] {
  const map = new Map<string, FilmLocation[]>();
  for (const loc of locations) {
    const key = placeKey(loc);
    const list = map.get(key) ?? [];
    list.push(loc);
    map.set(key, list);
  }

  const groups: PlaceGroup[] = [];
  for (const [key, locs] of map) {
    // Unique films at this place (by film key), keep first occurrence
    const seen = new Set<string>();
    const unique: FilmLocation[] = [];
    for (const loc of locs) {
      const fk = filmKey(loc);
      if (seen.has(fk)) continue;
      seen.add(fk);
      unique.push(loc);
    }
    unique.sort((a, b) => compareText(a.title, b.title));
    const thumb = pickThumb(unique);
    groups.push({
      key,
      name: unique[0].name,
      country: unique[0].country,
      lat: unique[0].lat,
      lng: unique[0].lng,
      imageUrl: thumb.imageUrl,
      posterUrl: thumb.posterUrl,
      locations: unique,
    });
  }
  return groups;
}

export function filterLocations(
  locations: FilmLocation[],
  opts: {
    query: string;
    kindFilter: "all" | LocationKind;
    countryFilter: string;
    mediaFilter: MediaFilter;
    /** Inclusive [from, to] year range; null/undefined means "any year". */
    yearRange?: [number, number] | null;
  },
): FilmLocation[] {
  const q = opts.query.trim().toLowerCase();
  const range = opts.yearRange ?? null;
  return locations.filter((loc) => {
    if (opts.kindFilter !== "all" && loc.kind !== opts.kindFilter) return false;
    if (range) {
      if (loc.year == null || loc.year < range[0] || loc.year > range[1]) {
        return false;
      }
    }
    if (opts.countryFilter !== "all" && loc.country !== opts.countryFilter) {
      return false;
    }
    if (!matchesMediaFilter(loc, opts.mediaFilter)) return false;
    if (!q) return true;
    return [loc.title, loc.name, loc.country, loc.summary ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

export function sortFilmGroups(groups: FilmGroup[], sort: SortOption): FilmGroup[] {
  const copy = [...groups];
  copy.sort((a, b) => {
    switch (sort) {
      case "title-asc":
        return compareText(a.title, b.title);
      case "title-desc":
        return compareText(b.title, a.title);
      case "year-newest":
        return (b.year ?? 0) - (a.year ?? 0) || compareText(a.title, b.title);
      case "year-oldest":
        return (a.year ?? 9999) - (b.year ?? 9999) || compareText(a.title, b.title);
      case "country-asc": {
        const ac = a.locations[0]?.country ?? "";
        const bc = b.locations[0]?.country ?? "";
        return compareText(ac, bc) || compareText(a.title, b.title);
      }
      default:
        return 0;
    }
  });
  return copy;
}

export function sortPlaceGroups(
  groups: PlaceGroup[],
  sort: SortOption,
): PlaceGroup[] {
  const copy = [...groups];
  copy.sort((a, b) => {
    switch (sort) {
      case "title-asc":
      case "title-desc": {
        const cmp = compareText(a.name, b.name);
        return sort === "title-desc" ? -cmp : cmp;
      }
      case "year-newest":
      case "year-oldest": {
        const ay = Math.max(...a.locations.map((l) => l.year ?? 0));
        const by = Math.max(...b.locations.map((l) => l.year ?? 0));
        const cmp = sort === "year-newest" ? by - ay : ay - by;
        return cmp || compareText(a.name, b.name);
      }
      case "country-asc":
        return compareText(a.country, b.country) || compareText(a.name, b.name);
      default:
        return 0;
    }
  });
  return copy;
}

export function groupRangeLabel(
  total: number,
  page: number,
  noun: string,
  pageSize: number,
): string {
  if (total === 0) return `0 ${noun}`;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return `Showing ${start}–${end} of ${total} ${noun}`;
}

export function boundsOf(locations: FilmLocation[]): {
  west: number;
  south: number;
  east: number;
  north: number;
} | null {
  if (locations.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const loc of locations) {
    west = Math.min(west, loc.lng);
    east = Math.max(east, loc.lng);
    south = Math.min(south, loc.lat);
    north = Math.max(north, loc.lat);
  }
  return { west, south, east, north };
}
