import {
  countPublishedLocations,
  queryMapFeatures,
} from "@/lib/locations";
import { parseBBox, parseMapFilters } from "@/lib/db/filters";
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
  const bbox = parseBBox(url.searchParams.get("bbox"));
  if (!bbox) {
    return Response.json(
      { error: "bbox=west,south,east,north is required" },
      { status: 400 },
    );
  }

  const zoom = Number(url.searchParams.get("zoom") ?? "2");
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 22) {
    return Response.json({ error: "Invalid zoom" }, { status: 400 });
  }

  const filters = parseMapFilters(url.searchParams);
  const [features, total] = await Promise.all([
    queryMapFeatures({ bbox, zoom, filters }),
    countPublishedLocations(filters),
  ]);

  return Response.json(
    { ...features, totalPublished: total },
    {
      headers: {
        "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
      },
    },
  );
}
