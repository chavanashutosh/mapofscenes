import { sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { createAiGuard, type AiGuardStore, type RateLimitHit } from "./ai-guard";

/** Postgres-backed guard store: cache and rate windows survive restarts. */
const postgresStore: AiGuardStore = {
  async readCache(key: string) {
    const rows = await getDb().execute<{ value: unknown }>(sql`
      SELECT value FROM ai_search_cache
      WHERE cache_key = ${key} AND expires_at > now()
      LIMIT 1
    `);
    return rows[0]?.value;
  },

  async writeCache(key: string, value: unknown, ttlMs: number) {
    const db = getDb();
    const ms = String(Math.max(1, Math.floor(ttlMs)));
    await db.execute(sql`
      INSERT INTO ai_search_cache (cache_key, value, expires_at)
      VALUES (
        ${key},
        ${JSON.stringify(value)}::jsonb,
        now() + (${ms}::bigint * interval '1 millisecond')
      )
      ON CONFLICT (cache_key) DO UPDATE SET
        value = EXCLUDED.value,
        expires_at = EXCLUDED.expires_at,
        created_at = now()
    `);
    // Cleanup is best-effort and must never fail the search.
    await db
      .execute(sql`DELETE FROM ai_search_cache WHERE expires_at <= now()`)
      .catch(() => {});
  },

  async hitRateLimit(clientKey: string, windowMs: number): Promise<RateLimitHit> {
    const db = getDb();
    const ms = String(Math.max(1, Math.floor(windowMs)));
    const rows = await db.execute<{
      count: number;
      window_start: string | Date;
      now: string | Date;
    }>(sql`
      INSERT INTO ai_rate_limits AS r (client_key, window_start, count)
      VALUES (${clientKey}, now(), 1)
      ON CONFLICT (client_key) DO UPDATE SET
        count = CASE
          WHEN r.window_start <= now() - (${ms}::bigint * interval '1 millisecond') THEN 1
          ELSE r.count + 1
        END,
        window_start = CASE
          WHEN r.window_start <= now() - (${ms}::bigint * interval '1 millisecond') THEN now()
          ELSE r.window_start
        END
      RETURNING r.count, r.window_start, now() AS now
    `);
    // Remove stale clients now and then so the table does not grow forever.
    if (Math.random() < 0.01) {
      await db
        .execute(sql`DELETE FROM ai_rate_limits WHERE window_start < now() - interval '1 day'`)
        .catch(() => {});
    }
    const row = rows[0];
    return {
      count: Number(row.count),
      windowStartMs: new Date(row.window_start).getTime(),
      nowMs: new Date(row.now).getTime(),
    };
  },
};

export const aiGuard = createAiGuard(postgresStore);
