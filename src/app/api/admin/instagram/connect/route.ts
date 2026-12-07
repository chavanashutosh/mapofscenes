import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInstagramOAuthUrl, isInstagramAppConfigured } from "@/lib/instagram";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isInstagramAppConfigured()) {
    return NextResponse.json(
      { error: "INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET are not set." },
      { status: 503 },
    );
  }
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(getInstagramOAuthUrl(state));
  res.cookies.set("ig_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
