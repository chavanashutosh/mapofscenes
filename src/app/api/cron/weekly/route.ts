import { isCronAuthorized, startWeeklyUpdate } from "@/lib/weekly-update";

export const dynamic = "force-dynamic";

/**
 * Starts the weekly catalogue update job for an external cron (for example a
 * Dokploy scheduled job). Needs the CRON_SECRET header. Returns 202 and the job
 * runs in the background. By default it respects the 7-day rule and the
 * Postgres lock; add ?force=1 to skip the 7-day rule.
 *
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" \
 *     https://mapofscenes.com/api/cron/weekly
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return Response.json(
      {
        error: "Cron trigger is not configured",
        message: "Set CRON_SECRET on the server.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const header =
    request.headers.get("authorization") ?? request.headers.get("x-cron-secret");
  if (!isCronAuthorized(header, secret)) {
    return Response.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const force = new URL(request.url).searchParams.get("force") === "1";
  const result = startWeeklyUpdate({ force });
  if (!result.started) {
    return Response.json(
      { ok: false, started: false, reason: result.reason },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { ok: true, started: true, mode: force ? "force" : "if-due" },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}

export const POST = handle;
export const GET = handle;
