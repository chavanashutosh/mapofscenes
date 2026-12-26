import { runAiSearch } from "@/lib/ai-search";
import { aiGuard } from "@/lib/ai-store";
import { clientKeyFromHeaders } from "@/lib/client-ip";
import {
  isBrowserMapRequest,
  mapPointsForbiddenResponse,
} from "@/lib/map-request";

export const dynamic = "force-dynamic";

/** Natural-language search for the interactive map search box. */
export async function GET(request: Request) {
  if (!isBrowserMapRequest(request)) {
    return mapPointsForbiddenResponse();
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q.length < 2) {
    return Response.json(
      { error: "Query too short", message: "Type at least two characters." },
      { status: 400 },
    );
  }

  try {
    const limit = await aiGuard.checkRateLimit(clientKeyFromHeaders(request.headers));
    if (!limit.ok) {
      return Response.json(
        { error: "Too many requests", message: "Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const data = await aiGuard.getAnswer(q, () => runAiSearch(q));
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[ai/search]", err);
    return Response.json(
      { error: "AI search failed", message: "AI search is not available right now." },
      { status: 500 },
    );
  }
}
