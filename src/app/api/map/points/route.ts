import { queryMapFeatures } from "@/lib/locations";
import {
  parseBBox,
  parseGeoRadius,
  parseMapFilters,
} from "@/lib/db/filters";
import {
  isBrowserMapRequest,
  mapPointsForbiddenResponse,
} from "@/lib/map-request";

export const dynamic = "force-dynamic";

/** Viewport pin/cluster feed for the browser map (not a bulk dump). */
export async function GET(request: Request) {
  if (!isBrowserMapRequest(request)) {
    return mapPointsForbiddenResponse();
  }

  const url = new URL(request.url);
  const radius = parseGeoRadius(url.searchParams);
  const bbox = parseBBox(url.searchParams.get("bbox"));
  if (!radius && !bbox) {
    return Response.json(
      { error: "bbox=west,south,east,north or lat/lng/radiusKm is required" },
      { status: 400 },
    );
  }

  const zoom = Number(url.searchParams.get("zoom") ?? "2");
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 22) {
    return Response.json({ error: "Invalid zoom" }, { status: 400 });
  }

  const filters = parseMapFilters(url.searchParams);
  const features = await queryMapFeatures({
    bbox: bbox ?? undefined,
    radius,
    zoom,
    filters,
  });

  return Response.json(features, {
    headers: {
      "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
    },
  });
}
