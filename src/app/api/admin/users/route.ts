import { NextResponse } from "next/server";
import { listPublicUsers, requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const users = await listPublicUsers();
  return NextResponse.json({ users });
}
