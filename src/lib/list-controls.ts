import type { FilmLocation } from "./types";

export type SortOption =
  | "title-asc"
  | "title-desc"
  | "year-newest"
  | "year-oldest"
  | "country-asc";

export type ViewMode = "list" | "tiles" | "compact";

export const PAGE_SIZE = 10;

export const VIEW_OPTIONS: { value: ViewMode; label: string }[] = [
  { value: "list", label: "List" },
  { value: "tiles", label: "Grid" },
  { value: "compact", label: "Card" },
];

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "title-asc", label: "Title A–Z" },
  { value: "title-desc", label: "Title Z–A" },
  { value: "year-newest", label: "Year newest" },
  { value: "year-oldest", label: "Year oldest" },
  { value: "country-asc", label: "Country A–Z" },
];

function compareText(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

export function sortLocations(
  locations: FilmLocation[],
  sort: SortOption,
): FilmLocation[] {
  const copy = [...locations];
  copy.sort((a, b) => {
    switch (sort) {
      case "title-asc":
        return compareText(a.title, b.title) || compareText(a.name, b.name);
      case "title-desc":
        return compareText(b.title, a.title) || compareText(a.name, b.name);
      case "year-newest":
        return (b.year ?? 0) - (a.year ?? 0) || compareText(a.title, b.title);
      case "year-oldest":
        return (a.year ?? 9999) - (b.year ?? 9999) || compareText(a.title, b.title);
      case "country-asc":
        return compareText(a.country, b.country) || compareText(a.title, b.title);
      default:
        return 0;
    }
  });
  return copy;
}

export function uniqueCountries(locations: FilmLocation[]): string[] {
  return [...new Set(locations.map((loc) => loc.country).filter(Boolean))].sort(
    compareText,
  );
}

export function pageSlice<T>(items: T[], page: number, pageSize = PAGE_SIZE): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function pageCount(total: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize) || 1);
}

export function rangeLabel(total: number, page: number, pageSize = PAGE_SIZE): string {
  if (total === 0) return "0 locations";
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return `Showing ${start}–${end} of ${total}`;
}
