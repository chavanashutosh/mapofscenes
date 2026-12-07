import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInstagramStatus } from "@/lib/instagram";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const status = await getInstagramStatus();
  return NextResponse.json(status);
}
