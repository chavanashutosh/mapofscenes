import { NextResponse } from "next/server";
import { getPublishedLocationById } from "@/lib/locations";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

/** Full record for one pin, loaded when its detail panel opens. */
export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  const location = await getPublishedLocationById(id);
  if (!location) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(location, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
