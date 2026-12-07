import { countryBounds, getMapMeta, searchMapPlaces } from "@/lib/locations";
import { searchTitles } from "@/lib/titles";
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
  const q = (url.searchParams.get("q") ?? "").trim();
  if (!q) {
    return Response.json({ titles: [], places: [], countries: [] });
  }

  const [titles, places, meta] = await Promise.all([
    searchTitles(q, 8),
    searchMapPlaces(q, 8),
    getMapMeta({}),
  ]);

  const qLower = q.toLowerCase();
  const countries = meta.countries
    .filter((c) => c.country.toLowerCase().includes(qLower))
    .slice(0, 6);

  const withBounds = await Promise.all(
    countries.map(async (c) => ({
      ...c,
      bounds: await countryBounds(c.country),
    })),
  );

  return Response.json({
    titles,
    places,
    countries: withBounds,
  });
}
