/**
 * Small offline checks for core logic and data files.
 * Run with: npm run test:core
 */
import { readFileSync, readdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parseAiQuery } from "../src/lib/ai-search";
import { clientKeyFromHeaders } from "../src/lib/client-ip";
import { parseSavedMapView } from "../src/lib/map-constants";
import { decodeCompact, encodeCompact } from "../src/lib/compact";
import { isRetryDisabled, nextRetrySeconds, parseRetryAfter } from "../src/lib/retry-after";
import {
  WEEKLY_UPDATE_INTERVAL_MS,
  isCronAuthorized,
  isWeeklyUpdateDue,
  isWeeklyUpdateEnabled,
} from "../src/lib/weekly-update";
import {
  AI_CACHE_TTL_MS,
  AI_RATE_MAX,
  AI_RATE_WINDOW_MS,
  aiCacheKey,
  createAiGuard,
  getAiSettings,
  type AiGuardStore,
} from "../src/lib/ai-guard";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;

function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function readJson(rel: string) {
  return JSON.parse(readFileSync(path.join(root, rel), "utf8"));
}

// 1. Built-in plain-English parser.
const countries = ["United States", "United Kingdom", "New Zealand", "Italy", "Japan"];
const q1 = parseAiQuery("horror films in the 1990s", countries);
check("parser: genre", q1.genre === "horror", JSON.stringify(q1));
check("parser: decade", q1.decade === 1990, JSON.stringify(q1));
const q2 = parseAiQuery("films directed by Christopher Nolan", countries);
check("parser: director", Boolean(q2.person?.toLowerCase().includes("christopher nolan")), JSON.stringify(q2));
check("parser: director role", q2.personRole === "director", JSON.stringify(q2));
const q3 = parseAiQuery("series with locations in New Zealand", countries);
check("parser: kind", q3.kind === "series", JSON.stringify(q3));
check("parser: country", q3.country === "New Zealand", JSON.stringify(q3));

// 2. Seed files are present, valid and consistent.
const titlesFile = readJson("data/titles.json");
const extrasFile = readJson("data/title-extras.json");
const locations = readJson("data/locations.json");
const studio = readJson("data/studio-locations.json");
check("seed: titles rows", Array.isArray(titlesFile.rows) && titlesFile.rows.length > 500000, `${titlesFile.rows?.length}`);
check("seed: extras rows", Array.isArray(extrasFile.rows) && extrasFile.rows.length > 100000, `${extrasFile.rows?.length}`);
check("seed: locations array", Array.isArray(locations) && locations.length > 100000, `${locations.length}`);
check("seed: studio array", Array.isArray(studio) && studio.length > 0, `${studio.length}`);
const titleQids = titlesFile.rows.map((r: unknown[]) => r[0]);
check("seed: unique title qids", new Set(titleQids).size === titleQids.length);
const locationIds = [...locations, ...studio].map((l: { id: string }) => l.id);
check("seed: unique location ids", new Set(locationIds).size === locationIds.length);
const badCoords = [...locations, ...studio].filter(
  (l: { lat: number; lng: number }) => !Number.isFinite(l.lat) || !Number.isFinite(l.lng),
).length;
check("seed: valid coordinates", badCoords === 0, `${badCoords} bad`);

// 3. Drizzle journal covers every SQL migration in order.
const journal = readJson("drizzle/meta/_journal.json");
const sqlFiles = readdirSync(path.join(root, "drizzle"))
  .filter((f) => f.endsWith(".sql"))
  .sort();
const tags = journal.entries.map((e: { tag: string }) => e.tag);
check("migrations: journal matches files", JSON.stringify(tags) === JSON.stringify(sqlFiles.map((f) => f.replace(/\.sql$/, ""))), `${tags.join(",")} vs ${sqlFiles.join(",")}`);
check(
  "migrations: sequential idx",
  journal.entries.every((e: { idx: number }, i: number) => e.idx === i),
);
check(
  "migrations: increasing timestamps",
  journal.entries.every((e: { when: number }, i: number, arr: { when: number }[]) => i === 0 || e.when > arr[i - 1].when),
);
const m3 = readFileSync(path.join(root, "drizzle/0003_catalog_stats_and_indexes.sql"), "utf8");
const m4 = readFileSync(path.join(root, "drizzle/0004_search_indexes.sql"), "utf8");
const m5 = readFileSync(path.join(root, "drizzle/0005_ai_search_guard.sql"), "utf8");
check("migrations: 0003 breakpoints", m3.split("--> statement-breakpoint").length >= 5);
check("migrations: 0004 breakpoints", m4.split("--> statement-breakpoint").length >= 8);
check("migrations: 0005 breakpoints", m5.split("--> statement-breakpoint").length >= 3);

// 3b. Client IP for the rate limit: Cloudflare header first, valid IP only, right-most proxy hop.
const headersWith = (values: Record<string, string>) => new Headers(values);
check(
  "client ip: Cloudflare header wins over spoofed forwarded chain",
  clientKeyFromHeaders(
    headersWith({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1, 2.2.2.2" }),
  ) === "203.0.113.9",
);
check(
  "client ip: uses right-most forwarded hop",
  clientKeyFromHeaders(headersWith({ "x-forwarded-for": "1.1.1.1, 198.51.100.7" })) === "198.51.100.7",
);
check(
  "client ip: rejects invalid Cloudflare value and falls back",
  clientKeyFromHeaders(
    headersWith({ "cf-connecting-ip": "not-an-ip", "x-forwarded-for": "198.51.100.7" }),
  ) === "198.51.100.7",
);
check(
  "client ip: invalid right-most hop does not use spoofed left hop",
  clientKeyFromHeaders(headersWith({ "x-forwarded-for": "1.1.1.1, unknown" })) === "local",
);
check(
  "client ip: parses IPv6 and port values",
  clientKeyFromHeaders(headersWith({ "cf-connecting-ip": "2001:DB8::1" })) === "2001:db8::1" &&
    clientKeyFromHeaders(headersWith({ "x-forwarded-for": "[2001:db8::2]:443" })) === "2001:db8::2" &&
    clientKeyFromHeaders(headersWith({ "x-real-ip": "198.51.100.8" })) === "198.51.100.8",
);
check("client ip: default local", clientKeyFromHeaders(new Headers()) === "local");

const packed = encodeCompact([
  {
    id: "wiki-photo",
    name: "Wiki",
    title: "Film",
    kind: "movie",
    lat: 1,
    lng: 2,
    country: "France",
    summary: "",
    imageUrl: "https://en.wikipedia.org/wiki/Special:FilePath/Wiki.jpg?width=800",
    posterUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/Poster.jpg?width=500",
    status: "published",
  },
]);
const unpacked = decodeCompact(packed)[0];
check(
  "compact urls: wikipedia and commons hosts survive the round trip",
  unpacked.imageUrl === "https://en.wikipedia.org/wiki/Special:FilePath/Wiki.jpg?width=800" &&
    unpacked.posterUrl === "https://commons.wikimedia.org/wiki/Special:FilePath/Poster.jpg?width=500",
  JSON.stringify(unpacked),
);

// 3c. Saved map view must reject bad coordinates and zoom values.
check(
  "saved view: accepts valid view",
  JSON.stringify(parseSavedMapView(JSON.stringify({ center: [-140, -30], zoom: 8 }))) ===
    JSON.stringify({ center: [-140, -30], zoom: 8 }),
);
check(
  "saved view: rejects bad latitude, longitude, zoom and JSON",
  parseSavedMapView(JSON.stringify({ center: [-30, -140], zoom: 8 })) === null &&
    parseSavedMapView(JSON.stringify({ center: [200, 10], zoom: 8 })) === null &&
    parseSavedMapView(JSON.stringify({ center: [10, 50], zoom: 2 })) === null &&
    parseSavedMapView(JSON.stringify({ center: [10, 50], zoom: 99 })) === null &&
    parseSavedMapView("not json") === null &&
    parseSavedMapView(null) === null,
);

async function runAsyncChecks() {
  // Fake store with the same shape as the Postgres store, so checks stay offline.
  const cache = new Map<string, unknown>();
  const rateHits = new Map<string, { count: number; windowStartMs: number }>();
  let clock = 1_000_000;
  const store: AiGuardStore = {
    async readCache(key) {
      return cache.get(key);
    },
    async writeCache(key, value) {
      cache.set(key, value);
    },
    async hitRateLimit(key, windowMs) {
      const entry = rateHits.get(key);
      if (!entry || entry.windowStartMs + windowMs <= clock) {
        rateHits.set(key, { count: 1, windowStartMs: clock });
        return { count: 1, windowStartMs: clock, nowMs: clock };
      }
      entry.count++;
      return { count: entry.count, windowStartMs: entry.windowStartMs, nowMs: clock };
    },
  };
  const guard = createAiGuard(store);

  // 4. AI answer cache: the second call must be served without calling the LLM helper.
  const question = "cache check: horror films in the 1990s";
  let computeCalls = 0;
  const compute = async () => {
    computeCalls++;
    return { answer: "cached answer", results: ["a"], usedLlm: true };
  };
  const first = await guard.getAnswer(question, compute);
  const second = await guard.getAnswer(`  ${question.toUpperCase()}  `, compute);
  check("ai cache: compute called once", computeCalls === 1, `called ${computeCalls} times`);
  check("ai cache: same answer on hit", JSON.stringify(first) === JSON.stringify(second));
  check("ai cache: key normalizes case and spaces", aiCacheKey("  Hello  ") === aiCacheKey("hello"));

  // 5. Rate limiter: allows N requests per window, blocks N+1, resets after the window.
  const oldMax = process.env.AI_RATE_LIMIT_MAX;
  const oldWindow = process.env.AI_RATE_LIMIT_WINDOW_MS;
  process.env.AI_RATE_LIMIT_MAX = "3";
  process.env.AI_RATE_LIMIT_WINDOW_MS = "60000";
  try {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await guard.checkRateLimit("test-ip"));
    check("rate limit: first N allowed", results.slice(0, 3).every((r) => r.ok));
    check("rate limit: N+1 blocked", !results[3].ok && results[3].retryAfter > 0, JSON.stringify(results[3]));
    clock += 60_001;
    check("rate limit: window reset allows again", (await guard.checkRateLimit("test-ip")).ok);
    check("rate limit: other client not blocked", (await guard.checkRateLimit("other-ip")).ok);
  } finally {
    if (oldMax === undefined) delete process.env.AI_RATE_LIMIT_MAX;
    else process.env.AI_RATE_LIMIT_MAX = oldMax;
    if (oldWindow === undefined) delete process.env.AI_RATE_LIMIT_WINDOW_MS;
    else process.env.AI_RATE_LIMIT_WINDOW_MS = oldWindow;
  }

  // 6. Environment settings: defaults, overrides, and invalid values fall back safely.
  const names = ["AI_CACHE_TTL_MS", "AI_RATE_LIMIT_MAX", "AI_RATE_LIMIT_WINDOW_MS"] as const;
  const saved = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  try {
    for (const n of names) delete process.env[n];
    const defaults = getAiSettings();
    check(
      "ai settings: defaults",
      defaults.cacheTtlMs === AI_CACHE_TTL_MS &&
        defaults.rateMax === AI_RATE_MAX &&
        defaults.rateWindowMs === AI_RATE_WINDOW_MS,
      JSON.stringify(defaults),
    );
    process.env.AI_CACHE_TTL_MS = "1234";
    process.env.AI_RATE_LIMIT_MAX = "7";
    process.env.AI_RATE_LIMIT_WINDOW_MS = "5000";
    const custom = getAiSettings();
    check(
      "ai settings: env overrides",
      custom.cacheTtlMs === 1234 && custom.rateMax === 7 && custom.rateWindowMs === 5000,
      JSON.stringify(custom),
    );
    process.env.AI_CACHE_TTL_MS = "abc";
    process.env.AI_RATE_LIMIT_MAX = "0";
    process.env.AI_RATE_LIMIT_WINDOW_MS = "-10";
    const invalid = getAiSettings();
      check("ai settings: invalid values use defaults",
    invalid.cacheTtlMs === AI_CACHE_TTL_MS &&
        invalid.rateMax === AI_RATE_MAX &&
        invalid.rateWindowMs === AI_RATE_WINDOW_MS,
      JSON.stringify(invalid),
    );

    // 7. Retry-After parsing: normal values, missing values, odd values, and a cap.
    check("retry-after: normal seconds", parseRetryAfter("38") === 38);
    check("retry-after: rounds up decimals", parseRetryAfter("2.3") === 3);
    check("retry-after: missing uses 60", parseRetryAfter(null) === 60 && parseRetryAfter("") === 60);
    check(
      "retry-after: odd values use 60",
      parseRetryAfter("abc") === 60 && parseRetryAfter("0") === 60 && parseRetryAfter("-5") === 60,
    );
    check("retry-after: capped at 3600", parseRetryAfter("999999") === 3600);

    // 8. Try again countdown: disabled while counting, enabled at zero, never negative.
    let left = 2;
    check("try again: disabled while counting", isRetryDisabled(left));
    left = nextRetrySeconds(left);
    check("try again: still disabled at 1", left === 1 && isRetryDisabled(left));
    left = nextRetrySeconds(left);
    check("try again: enabled at 0", left === 0 && !isRetryDisabled(left));
    check("try again: stays at 0", nextRetrySeconds(0) === 0 && nextRetrySeconds(-3) === 0);

    // 9. Weekly update job: due rule (7 days) and the on/off switch.
    const day = 24 * 60 * 60 * 1000;
    const base = 1_700_000_000_000;
    check("weekly update: due when never run", isWeeklyUpdateDue(null, base));
    check("weekly update: due when timestamp is bad", isWeeklyUpdateDue("not a date", base));
    check(
      "weekly update: not due after 6 days",
      !isWeeklyUpdateDue(new Date(base).toISOString(), base + 6 * day),
    );
    check(
      "weekly update: due after 7 days",
      isWeeklyUpdateDue(new Date(base).toISOString(), base + WEEKLY_UPDATE_INTERVAL_MS),
    );
    check(
      "weekly update: off in dev by default",
      !isWeeklyUpdateEnabled({ NODE_ENV: "development" } as NodeJS.ProcessEnv),
    );
    check(
      "weekly update: on in production by default",
      isWeeklyUpdateEnabled({ NODE_ENV: "production" } as NodeJS.ProcessEnv),
    );
    check(
      "weekly update: env override on and off",
      isWeeklyUpdateEnabled({
        NODE_ENV: "development",
        WEEKLY_UPDATE_ENABLED: "1",
      } as NodeJS.ProcessEnv) &&
        !isWeeklyUpdateEnabled({
          NODE_ENV: "production",
          WEEKLY_UPDATE_ENABLED: "0",
        } as NodeJS.ProcessEnv),
    );
    check(
      "cron trigger: accepts bearer and raw secret",
      isCronAuthorized("Bearer s3cret", "s3cret") &&
        isCronAuthorized("bearer s3cret", "s3cret") &&
        isCronAuthorized("s3cret", "s3cret"),
    );
    check(
      "cron trigger: rejects wrong, empty or missing secret",
      !isCronAuthorized("Bearer wrong", "s3cret") &&
        !isCronAuthorized("Bearer ", "s3cret") &&
        !isCronAuthorized(null, "s3cret") &&
        !isCronAuthorized("Bearer s3cret", "") &&
        !isCronAuthorized("Bearer s3cret", undefined),
    );
  } finally {
    for (const n of names) {
      if (saved[n] === undefined) delete process.env[n];
      else process.env[n] = saved[n];
    }
  }
}

runAsyncChecks()
  .catch((err) => {
    failed++;
    console.error("FAIL async checks threw", err);
  })
  .finally(() => {
    if (failed) {
      console.error(`\n${failed} check(s) failed.`);
      process.exit(1);
    }
    console.log("\nAll core checks passed.");
  });
