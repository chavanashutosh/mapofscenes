import { loadMapBootstrap } from "@/lib/map-bootstrap";
import {
  isBrowserMapRequest,
  mapPointsForbiddenResponse,
} from "@/lib/map-request";

export const dynamic = "force-dynamic";

/** One round-trip for map chrome: meta + pins + sidebar list. */
export async function GET(request: Request) {
  if (!isBrowserMapRequest(request)) {
    return mapPointsForbiddenResponse();
  }

  const url = new URL(request.url);
  try {
    const body = await loadMapBootstrap(url);
    return Response.json(body, {
      headers: {
        "Cache-Control": "private, max-age=45, stale-while-revalidate=90",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid request";
    return Response.json({ error: message }, { status: 400 });
  }
}