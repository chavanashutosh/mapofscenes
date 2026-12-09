import { parseGeoRadius, parseMapFilters } from "@/lib/db/filters";
import { getMapMeta } from "@/lib/locations";
import {
  isBrowserMapRequest,
  mapPointsForbiddenResponse,
} from "@/lib/map-request";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isBrowserMapRequest(request)) {
    return mapPointsForbiddenResponse();
  }

  const url = new URL(request.url);
  const filters = parseMapFilters(url.searchParams);
  const radius = parseGeoRadius(url.searchParams);
  const full = url.searchParams.get("full") === "1";
  const lite = !full && (url.searchParams.get("lite") === "1" || Boolean(radius));
  const meta = await getMapMeta(filters, {
    radius,
    countryLimit: full ? 500 : lite ? 40 : 500,
    skipHistogram: lite && !full,
  });
  return Response.json(meta, {
    headers: {
      "Cache-Control": "private, max-age=60, stale-while-revalidate=120",
    },
  });
}
