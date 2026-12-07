import { absoluteUrl } from "@/lib/site";

/**
 * Compact pin dumps are for the interactive map only. Browsers send
 * Sec-Fetch-Site: same-origin (or same-site) on navigated fetches; curl,
 * scrapers, and cross-site clients typically omit or send "none"/"cross-site".
 */
export function isBrowserMapRequest(request: Request): boolean {
  const site = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (site === "same-origin" || site === "same-site") return true;

  // Older browsers / some embedded webviews may omit Sec-Fetch-*. Fall back
  // to a same-origin Referer/Origin so the map still loads.
  const originHeader = request.headers.get("origin");
  const referer = request.headers.get("referer");
  let appOrigin: string;
  try {
    appOrigin = new URL(absoluteUrl("/")).origin;
  } catch {
    return false;
  }

  if (originHeader) {
    try {
      if (new URL(originHeader).origin === appOrigin) return true;
    } catch {
      /* ignore */
    }
  }
  if (referer) {
    try {
      if (new URL(referer).origin === appOrigin) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

export function mapPointsForbiddenResponse(): Response {
  return Response.json(
    {
      error: "Forbidden",
      message:
        "This compact pin feed is for the Map of Scenes UI only. For structured bulk JSON use the paid Agent API.",
      docs: absoluteUrl("/developers"),
      v1: absoluteUrl("/api/v1/locations"),
    },
    { status: 403 },
  );
}
