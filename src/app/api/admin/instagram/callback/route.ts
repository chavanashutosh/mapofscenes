import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { completeInstagramOAuth } from "@/lib/instagram";
import { absoluteUrl } from "@/lib/site";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.redirect(absoluteUrl("/login?next=/admin"));
  }

  const url = request.nextUrl;
  const error = url.searchParams.get("error");
  const errorDescription = url.searchParams.get("error_description");
  if (error) {
    return NextResponse.redirect(
      absoluteUrl(
        `/admin?ig=error&msg=${encodeURIComponent(errorDescription || error)}`,
      ),
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = request.cookies.get("ig_oauth_state")?.value;
  if (!code || !state || !expected || state !== expected) {
    return NextResponse.redirect(
      absoluteUrl("/admin?ig=error&msg=Invalid%20OAuth%20state"),
    );
  }

  try {
    await completeInstagramOAuth(code.replace(/#_+$/, ""));
    const res = NextResponse.redirect(absoluteUrl("/admin?ig=connected"));
    res.cookies.set("ig_oauth_state", "", { path: "/", maxAge: 0 });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth failed";
    return NextResponse.redirect(
      absoluteUrl(`/admin?ig=error&msg=${encodeURIComponent(msg)}`),
    );
  }
}
