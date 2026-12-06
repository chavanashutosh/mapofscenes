import { NextResponse } from "next/server";
import {
  checkRateLimit,
  extractBearerToken,
  findActiveKeyByRaw,
  toPublicLocation,
  touchApiKey,
} from "@/lib/api-keys";
import { getPublishedLocations } from "@/lib/locations";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = extractBearerToken(request);
  const key = await findActiveKeyByRaw(token);
  if (!key) {
    return NextResponse.json(
      {
        error: "Unauthorized",
        message:
          "Provide a valid Agent API key as Authorization: Bearer ra_… See /developers.",
        docs: absoluteUrl("/developers"),
      },
      { status: 401 },
    );
  }

  const rate = await checkRateLimit(key.id);
  if (!rate.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded", retryAfterSec: rate.retryAfterSec },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      },
    );
  }

  await touchApiKey(key.id);
  const locations = await getPublishedLocations();
  return NextResponse.json({
    count: locations.length,
    locations: locations.map(toPublicLocation),
  });
}
