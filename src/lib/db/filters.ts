import { and, eq, gte, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import type { MediaFilter } from "@/lib/media";
import type { LocationKind } from "@/lib/types";
import { locations } from "./schema";

export type LocationQueryFilters = {
  q?: string;
  kind?: "all" | LocationKind;
  country?: string;
  yearMin?: number | null;
  yearMax?: number | null;
  media?: MediaFilter;
  status?: "published" | "pending";
};

export type BBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export function parseBBox(raw: string | null): BBox | null {
  if (!raw) return null;
  const parts = raw.split(",").map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [west, south, east, north] = parts;
  if (south > north) return null;
  return { west, south, east, north };
}

export function buildLocationConditions(filters: LocationQueryFilters): SQL[] {
  const status = filters.status ?? "published";
  const conditions: SQL[] = [eq(locations.status, status)];

  if (filters.kind && filters.kind !== "all") {
    conditions.push(eq(locations.kind, filters.kind));
  }
  if (filters.country && filters.country !== "all") {
    conditions.push(eq(locations.country, filters.country));
  }
  if (filters.yearMin != null && Number.isFinite(filters.yearMin)) {
    conditions.push(gte(locations.year, filters.yearMin));
    conditions.push(isNotNull(locations.year));
  }
  if (filters.yearMax != null && Number.isFinite(filters.yearMax)) {
    conditions.push(lte(locations.year, filters.yearMax));
    conditions.push(isNotNull(locations.year));
  }

  switch (filters.media) {
    case "missing-photo":
      conditions.push(or(isNull(locations.imageUrl), eq(locations.imageUrl, ""))!);
      break;
    case "missing-poster":
      conditions.push(or(isNull(locations.posterUrl), eq(locations.posterUrl, ""))!);
      break;
    case "complete":
      conditions.push(ne(locations.imageUrl, ""));
      conditions.push(isNotNull(locations.imageUrl));
      conditions.push(ne(locations.posterUrl, ""));
      conditions.push(isNotNull(locations.posterUrl));
      break;
    default:
      break;
  }

  const q = filters.q?.trim();
  if (q) {
    const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;
    conditions.push(
      sql`(
        ${locations.title} ILIKE ${pattern} ESCAPE '\\'
        OR ${locations.name} ILIKE ${pattern} ESCAPE '\\'
        OR ${locations.country} ILIKE ${pattern} ESCAPE '\\'
        OR ${locations.summary} ILIKE ${pattern} ESCAPE '\\'
      )`,
    );
  }

  return conditions;
}

export function whereLocations(filters: LocationQueryFilters): SQL | undefined {
  const parts = buildLocationConditions(filters);
  return parts.length ? and(...parts) : undefined;
}

/** BBox that may cross the antimeridian (west > east). */
export function bboxCondition(bbox: BBox): SQL {
  const latOk = and(gte(locations.lat, bbox.south), lte(locations.lat, bbox.north))!;
  if (bbox.west <= bbox.east) {
    return and(latOk, gte(locations.lng, bbox.west), lte(locations.lng, bbox.east))!;
  }
  // Crosses ±180: lng >= west OR lng <= east
  return and(latOk, or(gte(locations.lng, bbox.west), lte(locations.lng, bbox.east)))!;
}

export function parseMapFilters(searchParams: URLSearchParams): LocationQueryFilters {
  const kindRaw = searchParams.get("kind") ?? "all";
  const kind =
    kindRaw === "movie" || kindRaw === "series" || kindRaw === "all" ? kindRaw : "all";
  const mediaRaw = searchParams.get("media") ?? "all";
  const media: MediaFilter =
    mediaRaw === "missing-photo" ||
    mediaRaw === "missing-poster" ||
    mediaRaw === "complete" ||
    mediaRaw === "all"
      ? mediaRaw
      : "all";
  const yearMin = searchParams.get("yearMin");
  const yearMax = searchParams.get("yearMax");
  return {
    q: searchParams.get("q") ?? undefined,
    kind,
    country: searchParams.get("country") ?? "all",
    yearMin: yearMin != null && yearMin !== "" ? Number(yearMin) : null,
    yearMax: yearMax != null && yearMax !== "" ? Number(yearMax) : null,
    media,
    status: "published",
  };
}
