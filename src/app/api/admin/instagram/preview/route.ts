import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { buildLocationShareCaption } from "@/lib/instagram-share";
import { getPublishedLocationById } from "@/lib/locations";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const locationId = request.nextUrl.searchParams.get("locationId")?.trim();
  if (!locationId) {
    return NextResponse.json({ error: "locationId required" }, { status: 400 });
  }
  const location = await getPublishedLocationById(locationId);
  if (!location) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({
    location: {
      id: location.id,
      name: location.name,
      title: location.title,
      country: location.country,
      year: location.year,
      imageUrl: location.imageUrl,
    },
    caption: buildLocationShareCaption(location),
  });
}
