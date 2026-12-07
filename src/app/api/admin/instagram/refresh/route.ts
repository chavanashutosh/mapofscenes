import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInstagramStatus, refreshInstagramToken } from "@/lib/instagram";

export async function POST() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await refreshInstagramToken();
    const status = await getInstagramStatus();
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Refresh failed" },
      { status: 400 },
    );
  }
}
