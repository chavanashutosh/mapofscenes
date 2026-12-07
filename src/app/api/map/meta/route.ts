import { parseMapFilters } from "@/lib/db/filters";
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
  const meta = await getMapMeta(filters);
  return Response.json(meta, {
    headers: {
      "Cache-Control": "private, max-age=60, stale-while-revalidate=120",
    },
  });
}
