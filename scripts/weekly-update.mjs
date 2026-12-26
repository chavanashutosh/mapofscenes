/**
 * Weekly catalogue update job.
 *
 * Adds new well-known films/series and filming locations from free Wikidata /
 * Wikipedia data, refreshes facts, posters and place photos, then writes the
 * seed files back under data/.
 *
 * Usage:
 *   node scripts/weekly-update.mjs --if-due   # run only when due (app scheduler / cron route)
 *   node scripts/weekly-update.mjs --force    # run now (npm run update:weekly)
 *
 * State lives in the Postgres `bootstrap_meta` table:
 *   weekly_update_last_run      ISO time of the last successful run
 *   weekly_update_last_attempt  epoch ms of the last start (24h retry cooldown)
 *   weekly_update_lock          "<runId>|<epoch ms>" while a run is active.
 *                               The owner refreshes it every 5 minutes; a lock
 *                               older than 30 minutes counts as stale (crashed).
 */
import { spawn } from "child_process";
import { randomBytes } from "crypto";
import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  try {
    const raw = readFileSync(path.join(root, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {
    /* ignore */
  }
}
loadEnv();
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const LOCK_STALE_MS = 30 * 60 * 1000;
const HEARTBEAT_MS = 5 * 60 * 1000;

const args = new Set(process.argv.slice(2));
const ifDue = args.has("--if-due") && !args.has("--force");

// New titles first, so the locations stage can link their filming places.
const STAGES = [
  "titles",
  "locations",
  "facts-extra",
  "facts",
  "posters",
  "location-photos",
];

const sql = postgres(process.env.DATABASE_URL, { max: 1, idle_timeout: 20 });

function runScript(script, scriptArgs = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, script), ...scriptArgs], {
      cwd: root,
      env: process.env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${script}${scriptArgs.length ? " " + scriptArgs.join(" ") : ""} exited with code ${code}`));
    });
  });
}

async function ensureMeta() {
  await sql`
    CREATE TABLE IF NOT EXISTS bootstrap_meta (
      key text PRIMARY KEY,
      value text NOT NULL
    )
  `;
}

async function readMeta(key) {
  const rows = await sql`SELECT value FROM bootstrap_meta WHERE key = ${key}`;
  return rows[0]?.value ?? null;
}

async function writeMeta(key, value) {
  await sql`
    INSERT INTO bootstrap_meta (key, value)
    VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}

const lockValue = (runId, at = Date.now()) => `${runId}|${at}`;

function lockStartedAt(value) {
  if (!value) return NaN;
  const sep = String(value).lastIndexOf("|");
  if (sep < 0) return NaN;
  return Number(String(value).slice(sep + 1));
}

/**
 * Claim the run lock with compare-and-swap. Returns the run id, or null when
 * another run holds a fresh lock. A malformed or stale lock can be taken over
 * only if its exact value is still there, so two takers cannot both win.
 */
async function claimLock(now) {
  const runId = randomBytes(8).toString("hex");
  const current = await readMeta("weekly_update_lock");
  if (current) {
    const started = lockStartedAt(current);
    if (Number.isFinite(started) && now - started < LOCK_STALE_MS) return null;
    const rows = await sql`
      UPDATE bootstrap_meta
      SET value = ${lockValue(runId, now)}
      WHERE key = 'weekly_update_lock' AND value = ${current}
      RETURNING key
    `;
    return rows.length ? runId : null;
  }
  const rows = await sql`
    INSERT INTO bootstrap_meta (key, value)
    VALUES ('weekly_update_lock', ${lockValue(runId, now)})
    ON CONFLICT (key) DO NOTHING
    RETURNING key
  `;
  return rows.length ? runId : null;
}

async function releaseLock(runId) {
  // Only the owner removes the lock; a stale takeover by another run is safe.
  await sql`
    DELETE FROM bootstrap_meta
    WHERE key = 'weekly_update_lock' AND value LIKE ${`${runId}|%`}
  `.catch(() => {});
}

async function main() {
  await ensureMeta();
  if ((await readMeta("catalogue_seeded")) !== "1") {
    console.log("[weekly-update] catalogue is not seeded yet — skip");
    return 0;
  }

  const now = Date.now();
  if (ifDue) {
    const lastRun = await readMeta("weekly_update_last_run");
    const lastRunMs = lastRun ? Date.parse(lastRun) : NaN;
    if (Number.isFinite(lastRunMs) && now - lastRunMs < WEEK_MS) {
      console.log(`[weekly-update] last run ${lastRun} — not due`);
      return 0;
    }
    const lastAttempt = Number(await readMeta("weekly_update_last_attempt"));
    if (Number.isFinite(lastAttempt) && lastAttempt > 0 && now - lastAttempt < RETRY_COOLDOWN_MS) {
      console.log("[weekly-update] recent attempt failed — retry in 24h");
      return 0;
    }
  }

  const runId = await claimLock(now);
  if (!runId) {
    console.log("[weekly-update] another run is active — skip");
    return 0;
  }

  const heartbeat = setInterval(() => {
    sql`
      UPDATE bootstrap_meta SET value = ${lockValue(runId)}
      WHERE key = 'weekly_update_lock' AND value LIKE ${`${runId}|%`}
    `.catch(() => {});
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  let failed = false;
  try {
    await writeMeta("weekly_update_last_attempt", String(now));
    console.log(`[weekly-update] start ${new Date(now).toISOString()} (run ${runId})`);
    for (const stage of STAGES) {
      console.log(`[weekly-update] stage: ${stage}`);
      const extra = stage === "location-photos" ? ["4000"] : [];
      await runScript("enrich-wikidata.mjs", [stage, ...extra]);
    }
    try {
      await runScript("export-seed-json.mjs");
    } catch (err) {
      // Seed files are only a fallback for new deploys; keep the update anyway.
      console.warn(`[weekly-update] seed export failed: ${err.message}`);
    }
    await writeMeta("weekly_update_last_run", new Date().toISOString());
    try {
      await sql`DELETE FROM ai_search_cache`;
    } catch {
      /* cache table may not exist yet */
    }
    console.log("[weekly-update] done");
  } catch (err) {
    failed = true;
    console.error("[weekly-update] failed:", err.message);
  } finally {
    clearInterval(heartbeat);
    await releaseLock(runId);
  }
  return failed ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error("[weekly-update] crashed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sql.end({ timeout: 5 }).catch(() => {});
  });
