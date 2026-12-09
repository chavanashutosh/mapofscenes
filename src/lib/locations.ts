import { promises as fs } from "fs";
import path from "path";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lte,
  max,
  min,
  sql,
} from "drizzle-orm";
import { getCached } from "./cache";
import { distanceMeters, normalizeTitle } from "./duplicates";
import { getDb } from "./db/client";
import {
  bboxCondition,
  isDefaultCatalogFilters,
  radiusCondition,
  type BBox,
  type GeoRadius,
  type LocationQueryFilters,
  whereLocations,
} from "./db/filters";
import { filmLocationToRow, rowToFilmLocation } from "./db/map-row";
import { locations } from "./db/schema";
import type { ContributePayload, FilmLocation, LocationKind } from "./types";

/** Compact location row for list/sheet — no credits/wiki arrays. */
function toLiteFilmLocation(row: {
  id: string;
  name: string;
  title: string;
  kind: string;
  year: number | null;
  lat: number;
  lng: number;
  country: string;
  imageUrl: string | null;
  posterUrl: string | null;
}): FilmLocation {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    kind: (row.kind === "series" ? "series" : "movie") as LocationKind,
    year: row.year ?? undefined,
    lat: row.lat,
    lng: row.lng,
    country: row.country,
    summary: "",
    imageUrl: row.imageUrl ?? "",
    posterUrl: row.posterUrl ?? undefined,
    status: "published",
  };
}

function spatialWhere(opts: { bbox?: BBox; radius?: GeoRadius | null }) {
  if (opts.radius) return radiusCondition(opts.radius);
  if (opts.bbox) return bboxCondition(opts.bbox);
  return undefined;
}

export { toGeoJSON } from "./geojson";

const dataDir = path.join(process.cwd(), "data");
const submissionsPath = path.join(dataDir, "submissions.json");

const POINT_CAP = 4000;
/** Smaller GeoJSON for GPS-radius mobile fetches — denser cities paint sooner. */
const RADIUS_POINT_CAP = 1500;
const CLUSTER_ZOOM_THRESHOLD = 11;

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeSubmissions(submissions: FilmLocation[]): Promise<void> {
  await fs.writeFile(
    submissionsPath,
    JSON.stringify(submissions, null, 2),
    "utf8",
  );
}

export async function getSubmissions(): Promise<FilmLocation[]> {
  return readJson<FilmLocation[]>(submissionsPath, []);
}

/** Cache-busting version from latest published update. */
export async function getDataVersion(): Promise<string> {
  const db = getDb();
  const [row] = await db
    .select({
      n: count(),
      latest: max(locations.updatedAt),
    })
    .from(locations)
    .where(eq(locations.status, "published"));
  return `${row?.n ?? 0}:${row?.latest?.toISOString() ?? "none"}`;
}

export async function countPublishedLocations(
  filters: LocationQueryFilters = {},
): Promise<number> {
  const db = getDb();
  const where = whereLocations({ ...filters, status: "published" });
  const [row] = await db.select({ n: count() }).from(locations).where(where);
  return Number(row?.n ?? 0);
}

export async function getPublishedLocationById(
  id: string,
): Promise<FilmLocation | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.id, id), eq(locations.status, "published")))
    .limit(1);
  return row ? rowToFilmLocation(row) : null;
}

export async function getLocationsByIds(ids: string[]): Promise<FilmLocation[]> {
  if (!ids.length) return [];
  const db = getDb();
  const rows = await db
    .select()
    .from(locations)
    .where(and(eq(locations.status, "published"), inArray(locations.id, ids)));
  const byId = new Map(rows.map((r) => [r.id, rowToFilmLocation(r)]));
  return ids.map((id) => byId.get(id)).filter((l): l is FilmLocation => Boolean(l));
}

/** Limited published sample — never loads the full catalogue. */
export async function getPublishedSample(limit = 20): Promise<FilmLocation[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(locations)
    .where(eq(locations.status, "published"))
    .orderBy(asc(locations.id))
    .limit(limit);
  return rows.map(rowToFilmLocation);
}

export async function getPublishedPage(opts: {
  limit: number;
  cursor?: string | null;
}): Promise<{ locations: FilmLocation[]; nextCursor: string | null; total: number }> {
  const limit = Math.min(Math.max(opts.limit, 1), 1000);
  const db = getDb();
  const total = await countPublishedLocations();
  const where = opts.cursor
    ? and(eq(locations.status, "published"), gt(locations.id, opts.cursor))
    : eq(locations.status, "published");
  const rows = await db
    .select()
    .from(locations)
    .where(where)
    .orderBy(asc(locations.id))
    .limit(limit + 1);
  const slice = rows.slice(0, limit).map(rowToFilmLocation);
  const nextCursor =
    rows.length > limit ? slice[slice.length - 1]?.id ?? null : null;
  return { locations: slice, nextCursor, total };
}

export async function listPublishedIdsPage(
  page: number,
  pageSize: number,
): Promise<{ ids: string[]; total: number }> {
  const db = getDb();
  const total = await countPublishedLocations();
  const offset = Math.max(0, page) * pageSize;
  const rows = await db
    .select({ id: locations.id })
    .from(locations)
    .where(eq(locations.status, "published"))
    .orderBy(asc(locations.id))
    .limit(pageSize)
    .offset(offset);
  return { ids: rows.map((r) => r.id), total };
}

/**
 * @deprecated Prefer paginated / filtered queries. Loads up to `cap` rows for
 * admin tools that still need a working set (e.g. audit).
 */
export async function getPublishedLocations(cap = 50_000): Promise<FilmLocation[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(locations)
    .where(eq(locations.status, "published"))
    .orderBy(asc(locations.id))
    .limit(cap);
  return rows.map(rowToFilmLocation);
}

/** Published + pending near a point with the same normalized title (contribute). */
export async function findNearbyDuplicateInDb(candidate: {
  title: string;
  lat: number;
  lng: number;
}): Promise<FilmLocation | null> {
  const titleKey = normalizeTitle(candidate.title);
  if (!titleKey) return null;
  const db = getDb();
  const delta = 0.02; // ~2 km box; refine with haversine
  const rows = await db
    .select()
    .from(locations)
    .where(
      and(
        gte(locations.lat, candidate.lat - delta),
        lte(locations.lat, candidate.lat + delta),
        gte(locations.lng, candidate.lng - delta),
        lte(locations.lng, candidate.lng + delta),
      ),
    )
    .limit(200);
  for (const row of rows) {
    const loc = rowToFilmLocation(row);
    if (normalizeTitle(loc.title) !== titleKey) continue;
    if (distanceMeters(candidate, loc) <= 100) return loc;
  }
  // Also check pending submissions (still JSON)
  const pending = await getSubmissions();
  for (const loc of pending) {
    if (normalizeTitle(loc.title) !== titleKey) continue;
    if (distanceMeters(candidate, loc) <= 100) return loc;
  }
  return null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

export async function addSubmission(
  payload: ContributePayload,
  submitter?: { id: string; email: string },
): Promise<FilmLocation> {
  const submissions = await getSubmissions();
  const id = `${slugify(payload.name) || "location"}-${Date.now()}`;

  const entry: FilmLocation = {
    id,
    name: payload.name.trim(),
    title: payload.title.trim(),
    kind: payload.kind,
    year: payload.year,
    lat: payload.lat,
    lng: payload.lng,
    country: payload.country.trim(),
    summary: payload.summary.trim(),
    imageUrl: payload.imageUrl.trim(),
    imageCredit: payload.imageCredit?.trim() || undefined,
    imageLicence: "User submission",
    posterUrl: payload.posterUrl?.trim() || undefined,
    posterCredit: payload.posterUrl?.trim()
      ? "User submission / studio artwork"
      : undefined,
    posterLicence: payload.posterUrl?.trim()
      ? "May be copyrighted — shown for identification only"
      : undefined,
    wikipediaUrls: payload.wikipediaUrls?.length
      ? payload.wikipediaUrls
      : undefined,
    sourceUrls: payload.sourceUrls?.length ? payload.sourceUrls : undefined,
    titleQid: payload.titleQid,
    status: "pending",
    submittedBy: submitter?.id,
    submittedByEmail: submitter?.email,
  };

  submissions.push(entry);
  await writeSubmissions(submissions);
  return entry;
}

export async function approveSubmission(
  id: string,
): Promise<{ ok: true; location: FilmLocation } | { error: string }> {
  const submissions = await getSubmissions();
  const index = submissions.findIndex((s) => s.id === id);
  if (index < 0) return { error: "Submission not found." };

  const [entry] = submissions.splice(index, 1);
  let published: FilmLocation = { ...entry, status: "published" };

  const db = getDb();
  const existing = await getPublishedLocationById(published.id);
  if (existing) {
    published = { ...published, id: `${published.id}-approved-${Date.now()}` };
  }

  await db.insert(locations).values(filmLocationToRow(published));
  await writeSubmissions(submissions);
  return { ok: true, location: published };
}

export async function rejectSubmission(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const submissions = await getSubmissions();
  const next = submissions.filter((s) => s.id !== id);
  if (next.length === submissions.length) {
    return { error: "Submission not found." };
  }
  await writeSubmissions(next);
  return { ok: true };
}

export type MapClusterFeature = {
  type: "Feature";
  properties: {
    cluster: true;
    count: number;
    point_count: number;
    point_count_abbreviated: string;
    movies: number;
  };
  geometry: { type: "Point"; coordinates: [number, number] };
};

export type MapPointFeature = {
  type: "Feature";
  properties: {
    cluster: false;
    id: string;
    kind: string;
    title: string;
    name: string;
    year: number;
    country: string;
  };
  geometry: { type: "Point"; coordinates: [number, number] };
};

export type MapFeaturesResponse = {
  type: "FeatureCollection";
  mode: "clusters" | "points";
  count: number;
  capped: boolean;
  features: (MapClusterFeature | MapPointFeature)[];
};

function bboxAreaDegrees(bbox: BBox): number {
  const latSpan = Math.max(0, bbox.north - bbox.south);
  const lngSpan = Math.max(0, bbox.east - bbox.west);
  return latSpan * lngSpan;
}

export async function refreshMapCatalogStats(): Promise<void> {
  const db = getDb();
  await db.execute(sql`REFRESH MATERIALIZED VIEW map_catalog_stats`);
}

async function readMapCatalogStats(): Promise<{
  total: number;
  movies: number;
  yearMin: number | null;
  yearMax: number | null;
} | null> {
  try {
    const db = getDb();
    const rows = await db.execute<{
      total: number;
      movies: number;
      year_min: number | null;
      year_max: number | null;
    }>(sql`
      SELECT total, movies, year_min, year_max
      FROM map_catalog_stats
      LIMIT 1
    `);
    const row = rows[0];
    if (!row) return null;
    return {
      total: Number(row.total),
      movies: Number(row.movies),
      yearMin: row.year_min != null ? Number(row.year_min) : null,
      yearMax: row.year_max != null ? Number(row.year_max) : null,
    };
  } catch {
    return null;
  }
}

function gridSizeForZoom(zoom: number): number {
  // Degrees per cell; coarser when zoomed out.
  if (zoom < 3) return 20;
  if (zoom < 5) return 8;
  if (zoom < 7) return 3;
  if (zoom < 9) return 1.2;
  return 0.4;
}

export async function queryMapFeatures(opts: {
  bbox?: BBox;
  radius?: GeoRadius | null;
  zoom: number;
  filters: LocationQueryFilters;
}): Promise<MapFeaturesResponse> {
  const cacheKey = JSON.stringify({
    kind: "points",
    bbox: opts.bbox ?? null,
    radius: opts.radius ?? null,
    zoom: opts.zoom,
    filters: opts.filters,
  });
  const largeClusters =
    !opts.radius &&
    opts.zoom < CLUSTER_ZOOM_THRESHOLD &&
    opts.bbox != null &&
    bboxAreaDegrees(opts.bbox) > 80;
  const ttl = largeClusters ? 300_000 : 30_000;
  return getCached(cacheKey, ttl, () => queryMapFeaturesInner(opts));
}

async function queryMapFeaturesInner(opts: {
  bbox?: BBox;
  radius?: GeoRadius | null;
  zoom: number;
  filters: LocationQueryFilters;
}): Promise<MapFeaturesResponse> {
  const db = getDb();
  const filterWhere = whereLocations({ ...opts.filters, status: "published" });
  const space = spatialWhere(opts);
  const where = space ? and(filterWhere, space) : filterWhere;
  // GPS-radius queries stay in points mode — 50 km is small; avoids zoom/cluster trap.
  const useClusters = !opts.radius && opts.zoom < CLUSTER_ZOOM_THRESHOLD;

  if (useClusters) {
    const cell = gridSizeForZoom(opts.zoom);
    const rows = await db.execute<{
      lat: number;
      lng: number;
      count: number;
      movies: number;
    }>(sql`
      SELECT
        AVG(${locations.lat})::float8 AS lat,
        AVG(${locations.lng})::float8 AS lng,
        COUNT(*)::int AS count,
        SUM(CASE WHEN ${locations.kind} = 'movie' THEN 1 ELSE 0 END)::int AS movies
      FROM ${locations}
      WHERE ${where}
      GROUP BY
        FLOOR(${locations.lat} / ${cell}),
        FLOOR(${locations.lng} / ${cell})
    `);

    // Use point_count so MapLibre layer filters stay unchanged.
    const features = rows.map((r) => {
      const count = Number(r.count);
      return {
        type: "Feature" as const,
        properties: {
          cluster: true as const,
          count,
          point_count: count,
          point_count_abbreviated: count >= 1000 ? `${Math.round(count / 100) / 10}k` : String(count),
          movies: Number(r.movies),
        },
        geometry: {
          type: "Point" as const,
          coordinates: [Number(r.lng), Number(r.lat)] as [number, number],
        },
      };
    });

    return {
      type: "FeatureCollection",
      mode: "clusters",
      count: features.reduce((n, f) => n + f.properties.count, 0),
      capped: false,
      features,
    };
  }

  const pointCap = opts.radius ? RADIUS_POINT_CAP : POINT_CAP;
  const rows = await db
    .select({
      id: locations.id,
      name: locations.name,
      title: locations.title,
      kind: locations.kind,
      year: locations.year,
      lat: locations.lat,
      lng: locations.lng,
      country: locations.country,
    })
    .from(locations)
    .where(where)
    .limit(pointCap + 1);

  const capped = rows.length > pointCap;
  const slice = rows.slice(0, pointCap);
  const features: MapPointFeature[] = slice.map((r) => ({
    type: "Feature",
    properties: {
      cluster: false,
      id: r.id,
      kind: r.kind,
      title: r.title,
      name: r.name,
      year: r.year ?? 0,
      country: r.country,
    },
    geometry: {
      type: "Point",
      coordinates: [r.lng, r.lat],
    },
  }));

  return {
    type: "FeatureCollection",
    mode: "points",
    count: features.length,
    capped,
    features,
  };
}

export async function getMapMeta(
  filters: LocationQueryFilters = {},
  opts: {
    radius?: GeoRadius | null;
    countryLimit?: number;
    skipHistogram?: boolean;
  } = {},
) {
  const cacheKey = JSON.stringify({
    kind: "meta",
    filters,
    radius: opts.radius ?? null,
    countryLimit: opts.countryLimit ?? 500,
    skipHistogram: opts.skipHistogram ?? false,
  });
  return getCached(cacheKey, 60_000, () => getMapMetaInner(filters, opts));
}

async function getMapMetaInner(
  filters: LocationQueryFilters,
  opts: {
    radius?: GeoRadius | null;
    countryLimit?: number;
    skipHistogram?: boolean;
  },
) {
  const db = getDb();
  const space = spatialWhere({ radius: opts.radius });
  const filterBase = whereLocations({ ...filters, status: "published", kind: "all" });
  const base = space ? and(filterBase, space) : filterBase;
  const yearFilter = whereLocations({
    ...filters,
    status: "published",
    yearMin: null,
    yearMax: null,
  });
  const yearHistWhere = space ? and(yearFilter, space) : yearFilter;
  const countryLimit = Math.min(Math.max(opts.countryLimit ?? 500, 20), 500);
  const skipHistogram = opts.skipHistogram === true;

  const useMvTotals = !space && isDefaultCatalogFilters(filters);
  const mvStats = useMvTotals ? await readMapCatalogStats() : null;

  const totalsPromise = mvStats
    ? Promise.resolve([
        {
          all: mvStats.total,
          movie: mvStats.movies,
          yearMin: mvStats.yearMin,
          yearMax: mvStats.yearMax,
        },
      ])
    : db
      .select({
        all: count(),
        movie: sql<number>`SUM(CASE WHEN ${locations.kind} = 'movie' THEN 1 ELSE 0 END)`,
        yearMin: min(locations.year),
        yearMax: max(locations.year),
      })
      .from(locations)
      .where(base);

  const [totalsRows, countryRows, decadeRows] = await Promise.all([
    totalsPromise,
    db
      .select({
        country: locations.country,
        count: count(),
      })
      .from(locations)
      .where(base)
      .groupBy(locations.country)
      .orderBy(desc(count()))
      .limit(countryLimit),
    skipHistogram
      ? Promise.resolve([] as { decade: number; count: number }[])
      : db.execute<{ decade: number; count: number }>(sql`
      SELECT (FLOOR(${locations.year} / 10) * 10)::int AS decade, COUNT(*)::int AS count
      FROM ${locations}
      WHERE ${yearHistWhere} AND ${locations.year} IS NOT NULL
      GROUP BY FLOOR(${locations.year} / 10)
      ORDER BY decade
    `),
  ]);
  const totals = totalsRows[0];

  const all = Number(totals?.all ?? 0);
  const movie = Number(totals?.movie ?? 0);
  return {
    total: all,
    kindCounts: { all, movie, series: all - movie },
    yearBounds: [
      totals?.yearMin != null ? Math.floor(totals.yearMin / 10) * 10 : 1900,
      totals?.yearMax ?? new Date().getFullYear(),
    ] as [number, number],
    countries: countryRows
      .filter((r) => r.country)
      .map((r) => ({ country: r.country, count: Number(r.count) })),
    yearHistogram: Object.fromEntries(
      decadeRows.map((r) => [String(r.decade), Number(r.count)]),
    ) as Record<string, number>,
  };
}

type ListGroup = {
  key: string;
  title?: string;
  name?: string;
  kind?: string;
  year?: number;
  country?: string;
  lat?: number;
  lng?: number;
  imageUrl: string;
  posterUrl?: string;
  locations: FilmLocation[];
};

const listTotalCache = new Map<string, { total: number; expires: number }>();

function listCacheKey(
  browse: string,
  filters: LocationQueryFilters,
  radius?: GeoRadius | null,
  bbox?: BBox,
): string {
  return JSON.stringify({
    browse,
    q: filters.q ?? "",
    kind: filters.kind ?? "all",
    country: filters.country ?? "all",
    yearMin: filters.yearMin ?? null,
    yearMax: filters.yearMax ?? null,
    media: filters.media ?? "all",
    lat: radius?.lat ?? null,
    lng: radius?.lng ?? null,
    radiusKm: radius?.radiusKm ?? null,
    bbox: bbox ?? null,
  });
}

async function cachedGroupTotal(
  key: string,
  compute: () => Promise<number>,
  ttlMs = 90_000,
): Promise<number> {
  const hit = listTotalCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.total;
  const total = await compute();
  listTotalCache.set(key, { total, expires: Date.now() + ttlMs });
  return total;
}

export async function queryListGroups(opts: {
  browse: "films" | "places";
  sort: string;
  page: number;
  pageSize: number;
  filters: LocationQueryFilters;
  radius?: GeoRadius | null;
  bbox?: BBox;
}): Promise<{
  total: number;
  page: number;
  pageSize: number;
  groups: ListGroup[];
}> {
  const db = getDb();
  const page = Math.max(1, opts.page);
  const pageSize = Math.min(Math.max(opts.pageSize, 1), 50);
  const offset = (page - 1) * pageSize;
  const filterWhere = whereLocations({ ...opts.filters, status: "published" });
  const space = spatialWhere({ bbox: opts.bbox, radius: opts.radius });
  const where = space ? and(filterWhere, space) : filterWhere;
  const cacheKey = listCacheKey(opts.browse, opts.filters, opts.radius, opts.bbox);

  if (opts.browse === "films") {
    let orderSql;
    switch (opts.sort) {
      case "title-desc":
        orderSql = sql`title DESC, kind ASC, year ASC NULLS LAST`;
        break;
      case "year-newest":
        orderSql = sql`year DESC NULLS LAST, title ASC, kind ASC`;
        break;
      case "year-oldest":
        orderSql = sql`year ASC NULLS LAST, title ASC, kind ASC`;
        break;
      case "country-asc":
        // Country varies inside a title group; keep title order for index use.
        orderSql = sql`title ASC, kind ASC, year ASC NULLS LAST`;
        break;
      default:
        orderSql = sql`title ASC, kind ASC, year ASC NULLS LAST`;
    }

    const total = await cachedGroupTotal(cacheKey, async () => {
      const countRows = await db.execute<{ n: number }>(sql`
        SELECT COUNT(*)::int AS n FROM (
          SELECT 1
          FROM ${locations}
          WHERE ${where}
          GROUP BY title, kind, year
        ) t
      `);
      return Number(countRows[0]?.n ?? 0);
    });

    // Lightweight page of group keys — no ARRAY_AGG over the whole table.
    const groupRows = await db.execute<{
      title: string;
      kind: string;
      year: number | null;
    }>(sql`
      SELECT title, kind, year
      FROM ${locations}
      WHERE ${where}
      GROUP BY title, kind, year
      ORDER BY ${orderSql}
      LIMIT ${pageSize} OFFSET ${offset}
    `);

    if (!groupRows.length) {
      return { total, page, pageSize, groups: [] };
    }

    const groupMatch = sql.join(
      groupRows.map(
        (g) => sql`(
          ${locations.title} = ${g.title}
          AND ${locations.kind} = ${g.kind}
          AND ${locations.year} IS NOT DISTINCT FROM ${g.year}
        )`,
      ),
      sql` OR `,
    );

    const locRows = await db
      .select({
        id: locations.id,
        name: locations.name,
        title: locations.title,
        kind: locations.kind,
        year: locations.year,
        lat: locations.lat,
        lng: locations.lng,
        country: locations.country,
        imageUrl: locations.imageUrl,
        posterUrl: locations.posterUrl,
      })
      .from(locations)
      .where(and(where, sql`(${groupMatch})`))
      .orderBy(asc(locations.title), asc(locations.kind), asc(locations.name));

    const byKey = new Map<string, FilmLocation[]>();
    for (const row of locRows) {
      const key = `${row.title.toLowerCase()}|${row.kind}|${row.year ?? ""}`;
      const list = byKey.get(key) ?? [];
      if (list.length < 40) list.push(toLiteFilmLocation(row));
      byKey.set(key, list);
    }

    const groups: ListGroup[] = groupRows.map((g) => {
      const key = `${g.title.toLowerCase()}|${g.kind}|${g.year ?? ""}`;
      const locs = byKey.get(key) ?? [];
      const withImage = locs.find((l) => l.imageUrl);
      const withPoster = locs.find((l) => l.posterUrl);
      return {
        key,
        title: g.title,
        kind: g.kind,
        year: g.year ?? undefined,
        imageUrl: withImage?.imageUrl ?? "",
        posterUrl: withPoster?.posterUrl,
        locations: locs,
      };
    });

    return { total, page, pageSize, groups };
  }

  // places
  let placeOrder;
  switch (opts.sort) {
    case "title-desc":
      placeOrder = sql`name_key DESC, country_key ASC`;
      break;
    case "country-asc":
      placeOrder = sql`country_key ASC, name_key ASC`;
      break;
    case "year-newest":
      placeOrder = sql`max_year DESC NULLS LAST, name_key ASC`;
      break;
    case "year-oldest":
      placeOrder = sql`min_year ASC NULLS LAST, name_key ASC`;
      break;
    default:
      placeOrder = sql`name_key ASC, country_key ASC`;
  }

  const total = await cachedGroupTotal(cacheKey, async () => {
    const placeCount = await db.execute<{ n: number }>(sql`
      SELECT COUNT(*)::int AS n FROM (
        SELECT 1
        FROM ${locations}
        WHERE ${where}
        GROUP BY lower(name), lower(country), ROUND(lat::numeric, 3), ROUND(lng::numeric, 3)
      ) t
    `);
    return Number(placeCount[0]?.n ?? 0);
  });

  const placeRows = await db.execute<{
    name: string;
    country: string;
    lat: number;
    lng: number;
    name_key: string;
    country_key: string;
    lat_key: number;
    lng_key: number;
  }>(sql`
    SELECT
      MIN(name) AS name,
      MIN(country) AS country,
      AVG(lat)::float8 AS lat,
      AVG(lng)::float8 AS lng,
      lower(name) AS name_key,
      lower(country) AS country_key,
      ROUND(lat::numeric, 3)::float8 AS lat_key,
      ROUND(lng::numeric, 3)::float8 AS lng_key,
      MAX(year) AS max_year,
      MIN(year) AS min_year
    FROM ${locations}
    WHERE ${where}
    GROUP BY lower(name), lower(country), ROUND(lat::numeric, 3), ROUND(lng::numeric, 3)
    ORDER BY ${placeOrder}
    LIMIT ${pageSize} OFFSET ${offset}
  `);

  if (!placeRows.length) {
    return { total, page, pageSize, groups: [] };
  }

  const placeMatch = sql.join(
    placeRows.map(
      (g) => sql`(
        lower(${locations.name}) = ${g.name_key}
        AND lower(${locations.country}) = ${g.country_key}
        AND ROUND(${locations.lat}::numeric, 3) = ${g.lat_key}
        AND ROUND(${locations.lng}::numeric, 3) = ${g.lng_key}
      )`,
    ),
    sql` OR `,
  );

  const placeLocRows = await db
    .select({
      id: locations.id,
      name: locations.name,
      title: locations.title,
      kind: locations.kind,
      year: locations.year,
      lat: locations.lat,
      lng: locations.lng,
      country: locations.country,
      imageUrl: locations.imageUrl,
      posterUrl: locations.posterUrl,
    })
    .from(locations)
    .where(and(where, sql`(${placeMatch})`))
    .orderBy(asc(locations.title), asc(locations.name));

  const placeByKey = new Map<string, FilmLocation[]>();
  for (const row of placeLocRows) {
    const key = `${row.name.toLowerCase()}|${row.country.toLowerCase()}|${row.lat.toFixed(3)}|${row.lng.toFixed(3)}`;
    const list = placeByKey.get(key) ?? [];
    if (list.length < 40) list.push(toLiteFilmLocation(row));
    placeByKey.set(key, list);
  }

  const groups: ListGroup[] = placeRows.map((g) => {
    const lat = Number(g.lat);
    const lng = Number(g.lng);
    const key = `${g.name_key}|${g.country_key}|${Number(g.lat_key).toFixed(3)}|${Number(g.lng_key).toFixed(3)}`;
    const locs =
      placeByKey.get(key) ??
      placeByKey.get(
        `${g.name.toLowerCase()}|${g.country.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`,
      ) ??
      [];
    const withImage = locs.find((l) => l.imageUrl);
    const withPoster = locs.find((l) => l.posterUrl);
    return {
      key: `${g.name}|${g.country}|${lat.toFixed(3)}|${lng.toFixed(3)}`,
      name: g.name,
      country: g.country,
      lat,
      lng,
      imageUrl: withImage?.imageUrl ?? "",
      posterUrl: withPoster?.posterUrl,
      locations: locs,
    };
  });

  return { total, page, pageSize, groups };
}

export async function searchMapPlaces(query: string, limit = 8) {
  const q = query.trim();
  if (!q) return [];
  const db = getDb();
  const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;
  const rows = await db.execute<{
    name: string;
    country: string;
    lat: number;
    lng: number;
    ids: string[];
  }>(sql`
    SELECT
      (ARRAY_AGG(name))[1] AS name,
      (ARRAY_AGG(country))[1] AS country,
      AVG(lat)::float8 AS lat,
      AVG(lng)::float8 AS lng,
      ARRAY_AGG(id) AS ids
    FROM ${locations}
    WHERE ${locations.status} = 'published'
      AND (
        ${locations.name} ILIKE ${pattern} ESCAPE '\\'
        OR ${locations.country} ILIKE ${pattern} ESCAPE '\\'
      )
    GROUP BY lower(name), lower(country)
    ORDER BY COUNT(*) DESC
    LIMIT ${limit}
  `);

  const allIds = rows.flatMap((r) => r.ids ?? []);
  const locById = new Map(
    (await getLocationsByIds(allIds)).map((l) => [l.id, l]),
  );

  return rows.map((r) => ({
    key: `${r.name}|${r.country}`,
    name: r.name,
    country: r.country,
    locations: (r.ids ?? [])
      .map((id) => locById.get(id))
      .filter((l): l is FilmLocation => Boolean(l)),
  }));
}

export async function getLocationsForTitle(qid: string): Promise<FilmLocation[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(locations)
    .where(and(eq(locations.status, "published"), eq(locations.titleQid, qid)));
  return rows.map(rowToFilmLocation);
}

export async function countryBounds(country: string): Promise<BBox | null> {
  const db = getDb();
  const [row] = await db
    .select({
      west: min(locations.lng),
      east: max(locations.lng),
      south: min(locations.lat),
      north: max(locations.lat),
    })
    .from(locations)
    .where(
      and(eq(locations.status, "published"), eq(locations.country, country)),
    );
  if (
    row?.west == null ||
    row.east == null ||
    row.south == null ||
    row.north == null
  ) {
    return null;
  }
  return {
    west: row.west,
    south: row.south,
    east: row.east,
    north: row.north,
  };
}
