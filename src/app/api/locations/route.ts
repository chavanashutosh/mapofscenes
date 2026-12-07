import { NextResponse } from "next/server";
import { getFreeSampleSize, toPublicLocation } from "@/lib/api-keys";
import { countPublishedLocations, getPublishedSample } from "@/lib/locations";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Free sample only. Full dump requires Agent API key at /api/v1/locations. */
export async function GET() {
  const sampleSize = getFreeSampleSize();
  const [sample, totalPublished] = await Promise.all([
    getPublishedSample(sampleSize),
    countPublishedLocations(),
  ]);

  return NextResponse.json({
    sample: true,
    sampleSize,
    totalPublished,
    message:
      "Anonymous access returns a free sample. Full structured export requires an Agent API key.",
    docs: absoluteUrl("/developers"),
    v1: absoluteUrl("/api/v1/locations"),
    locations: sample.map(toPublicLocation),
  });
}
