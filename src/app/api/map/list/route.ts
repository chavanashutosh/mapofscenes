import { PAGE_SIZE } from "@/lib/list-controls";
import { parseGeoRadius, parseMapFilters } from "@/lib/db/filters";
import { queryListGroups } from "@/lib/locations";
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
  const browse = url.searchParams.get("browse") === "places" ? "places" : "films";
  const sort = url.searchParams.get("sort") ?? "title-asc";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const filters = parseMapFilters(url.searchParams);
  const radius = parseGeoRadius(url.searchParams);

  const result = await queryListGroups({
    browse,
    sort,
    page,
    pageSize: PAGE_SIZE,
    filters,
    radius,
  });

  return Response.json(result, {
    headers: {
      "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
    },
  });
}
