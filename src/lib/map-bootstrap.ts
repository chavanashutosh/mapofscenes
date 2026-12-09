import { PAGE_SIZE } from "@/lib/list-controls";
import {
  parseBBox,
  parseGeoRadius,
  parseMapFilters,
  type BBox,
  type GeoRadius,
} from "@/lib/db/filters";
import { LIST_ZOOM_MIN } from "@/lib/map-constants";
import {
  getMapMeta,
  queryListGroups,
  queryMapFeatures,
  type MapFeaturesResponse,
} from "@/lib/locations";

export type MapBootstrapResult = {
  meta: Awaited<ReturnType<typeof getMapMeta>>;
  points: MapFeaturesResponse;
  list: Awaited<ReturnType<typeof queryListGroups>> | null;
};

export function parseBootstrapRequest(url: URL): {
  filters: ReturnType<typeof parseMapFilters>;
  radius: GeoRadius | null;
  bbox: BBox | null;
  zoom: number;
  browse: "films" | "places";
  sort: string;
  page: number;
  liteMeta: boolean;
} {
  const filters = parseMapFilters(url.searchParams);
  const radius = parseGeoRadius(url.searchParams);
  const bbox = parseBBox(url.searchParams.get("bbox"));
  const zoom = Number(url.searchParams.get("zoom") ?? "2");
  const browse = url.searchParams.get("browse") === "places" ? "places" : "films";
  const sort = url.searchParams.get("sort") ?? "title-asc";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const full = url.searchParams.get("full") === "1";
  const liteMeta = !full && (url.searchParams.get("lite") === "1" || Boolean(radius));

  return {
    filters,
    radius,
    bbox,
    zoom: Number.isFinite(zoom) ? zoom : 2,
    browse,
    sort,
    page,
    liteMeta,
  };
}

export async function loadMapBootstrap(url: URL): Promise<MapBootstrapResult> {
  const parsed = parseBootstrapRequest(url);
  const { filters, radius, bbox, zoom, browse, sort, page, liteMeta } = parsed;

  if (!radius && !bbox) {
    throw new Error("bbox or lat/lng/radiusKm required");
  }

  const includeList = url.searchParams.get("list") !== "0";
  const canList =
    includeList &&
    (Boolean(radius) ||
      (bbox != null && (zoom >= LIST_ZOOM_MIN || Boolean(filters.q?.trim()))));

  const [meta, points, list] = await Promise.all([
    getMapMeta(filters, {
      radius,
      countryLimit: liteMeta ? 40 : 500,
      skipHistogram: liteMeta,
    }),
    queryMapFeatures({
      bbox: bbox ?? undefined,
      radius,
      zoom,
      filters,
    }),
    canList
      ? queryListGroups({
          browse,
          sort,
          page,
          pageSize: PAGE_SIZE,
          filters,
          radius,
          bbox: bbox ?? undefined,
        })
      : Promise.resolve(null),
  ]);

  return { meta, points, list };
}