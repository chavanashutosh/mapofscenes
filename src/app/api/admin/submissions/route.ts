import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSubmissions } from "@/lib/locations";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const submissions = await getSubmissions();
  return NextResponse.json({ submissions });
}
