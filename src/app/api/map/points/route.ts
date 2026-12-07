import { createHash } from "crypto";
import { encodeCompact } from "@/lib/compact";
import { getDataVersion, getPublishedLocations } from "@/lib/locations";
import {
  isBrowserMapRequest,
  mapPointsForbiddenResponse,
} from "@/lib/map-request";

export const dynamic = "force-dynamic";

let memo: { version: string; body: string; etag: string } | null = null;

/** Every published pin in the compact map format (see lib/compact.ts). */
export async function GET(request: Request) {
  if (!isBrowserMapRequest(request)) {
    return mapPointsForbiddenResponse();
  }

  const version = await getDataVersion();
  if (!memo || memo.version !== version) {
    const body = JSON.stringify(encodeCompact(await getPublishedLocations()));
    const etag = `"${createHash("sha1").update(version).digest("hex").slice(0, 16)}"`;
    memo = { version, body, etag };
  }
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, max-age=0, must-revalidate",
    ETag: memo.etag,
  };
  if (request.headers.get("if-none-match") === memo.etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(memo.body, { headers });
}
