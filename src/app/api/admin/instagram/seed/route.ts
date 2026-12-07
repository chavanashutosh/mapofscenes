import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { publishLocationImage } from "@/lib/instagram";
import { getPublishedLocationById } from "@/lib/locations";

const SEED_IDS = [
  "hobbiton-matamata",
  "glenfinnan-viaduct",
  "skellig-michael",
  "dubrovnik-kings-landing",
  "plaza-espana-seville",
  "alnwick-castle",
] as const;

/** Publish the showcase location pack (skips locations without imageUrl). */
export async function POST() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results: Array<{ id: string; ok: boolean; mediaId?: string; error?: string }> =
    [];

  for (const id of SEED_IDS) {
    const location = await getPublishedLocationById(id);
    if (!location?.imageUrl) {
      results.push({ id, ok: false, error: "Missing location or imageUrl" });
      continue;
    }
    try {
      const published = await publishLocationImage({ location });
      results.push({ id, ok: true, mediaId: published.mediaId });
    } catch (error) {
      results.push({
        id,
        ok: false,
        error: error instanceof Error ? error.message : "Publish failed",
      });
    }
  }

  return NextResponse.json({ results });
}
