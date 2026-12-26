import { spawn } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

/**
 * In-app scheduler for the weekly catalogue update job.
 *
 * The server checks every 6 hours. When the last successful run is 7 days old
 * (or missing), it starts `scripts/weekly-update.mjs --if-due` as a separate
 * Node process. The script owns the Postgres lock and the 7-day rule, so
 * several server instances, restarts, or the cron route never run two updates
 * at once.
 *
 * On by default in production. Set WEEKLY_UPDATE_ENABLED=0 to turn it off,
 * or =1 to turn it on in development.
 */

export const WEEKLY_UPDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
export const WEEKLY_UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;
export const WEEKLY_UPDATE_FIRST_CHECK_MS = 2 * 60 * 1000;

export function isWeeklyUpdateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.WEEKLY_UPDATE_ENABLED?.trim().toLowerCase();
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return env.NODE_ENV === "production";
}

export function isWeeklyUpdateDue(lastRunIso: string | null | undefined, nowMs: number): boolean {
  if (!lastRunIso) return true;
  const last = Date.parse(lastRunIso);
  if (!Number.isFinite(last)) return true;
  return nowMs - last >= WEEKLY_UPDATE_INTERVAL_MS;
}

async function readLastRun(): Promise<string | null> {
  try {
    const rows = await getDb().execute<{ value: string }>(
      sql`SELECT value FROM bootstrap_meta WHERE key = 'weekly_update_last_run'`,
    );
    return rows[0]?.value ?? null;
  } catch {
    // Table is not created yet (first boot import still running). Try later.
    return null;
  }
}

/** Start the job as a separate Node process. The script decides due/lock. */
export function startWeeklyUpdate(options: { force?: boolean } = {}): {
  started: boolean;
  reason?: string;
} {
  const script = path.join(process.cwd(), "scripts", "weekly-update.mjs");
  if (!existsSync(script)) {
    return { started: false, reason: "job script is missing" };
  }
  const child = spawn(process.execPath, [script, options.force ? "--force" : "--if-due"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
  });
  child.on("error", (err) => {
    console.warn(`[weekly-update] could not start job: ${err.message}`);
  });
  child.unref();
  return { started: true };
}

async function checkAndStart(): Promise<void> {
  const lastRun = await readLastRun();
  if (!isWeeklyUpdateDue(lastRun, Date.now())) return;
  console.log("[weekly-update] update is due — starting weekly job");
  const result = startWeeklyUpdate();
  if (!result.started) console.warn(`[weekly-update] job not started: ${result.reason}`);
}

/**
 * Checks the cron secret header. Accepts "Bearer <secret>" or the raw secret.
 * Compares SHA-256 digests in constant time so the length never leaks.
 */
export function isCronAuthorized(
  header: string | null | undefined,
  secret: string | undefined,
): boolean {
  const expected = secret?.trim();
  const raw = header?.trim();
  if (!expected || !raw) return false;
  const token = /^Bearer\s+/i.test(raw) ? raw.replace(/^Bearer\s+/i, "").trim() : raw;
  if (!token) return false;
  const a = createHash("sha256").update(token).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

const globalForScheduler = globalThis as typeof globalThis & {
  __weeklyUpdateSchedulerStarted?: boolean;
};

export function startWeeklyUpdateScheduler(): void {
  if (!isWeeklyUpdateEnabled()) return;
  if (globalForScheduler.__weeklyUpdateSchedulerStarted) return;
  globalForScheduler.__weeklyUpdateSchedulerStarted = true;

  const check = () => {
    void checkAndStart().catch((err) => console.warn("[weekly-update] check failed:", err));
  };
  const first = setTimeout(check, WEEKLY_UPDATE_FIRST_CHECK_MS);
  first.unref?.();
  const timer = setInterval(check, WEEKLY_UPDATE_CHECK_MS);
  timer.unref?.();
  console.log("[weekly-update] scheduler started (weekly catalogue update)");
}
