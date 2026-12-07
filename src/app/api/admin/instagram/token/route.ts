import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  getInstagramStatus,
  storeManualInstagramToken,
} from "@/lib/instagram";

/** Paste a long-lived token from the Meta App Dashboard when OAuth is not ready. */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    accessToken?: string;
    userId?: string;
    username?: string;
    expiresInSeconds?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    await storeManualInstagramToken({
      accessToken: body.accessToken || "",
      userId: body.userId || "",
      username: body.username,
      expiresInSeconds: body.expiresInSeconds,
    });
    const status = await getInstagramStatus();
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not store token" },
      { status: 400 },
    );
  }
}
