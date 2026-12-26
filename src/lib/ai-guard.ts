/** Safe defaults for the AI search guard. */
export const AI_CACHE_TTL_MS = 10 * 60_000;
export const AI_RATE_WINDOW_MS = 60_000;
export const AI_RATE_MAX = 20;

function envPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.floor(value);
}

/** Reads guard settings from the environment. Missing or invalid values use safe defaults. */
export function getAiSettings() {
  return {
    cacheTtlMs: envPositiveInt("AI_CACHE_TTL_MS", AI_CACHE_TTL_MS),
    rateWindowMs: envPositiveInt("AI_RATE_LIMIT_WINDOW_MS", AI_RATE_WINDOW_MS),
    rateMax: envPositiveInt("AI_RATE_LIMIT_MAX", AI_RATE_MAX),
  };
}

/** Cache key ignores leading/trailing spaces and letter case. */
export function aiCacheKey(question: string): string {
  return `ai:search:v1:${question.trim().toLowerCase()}`;
}

export type RateLimitResult = { ok: boolean; retryAfter: number };

export type RateLimitHit = {
  count: number;
  windowStartMs: number;
  nowMs: number;
};

/** Storage used by the guard. The app uses Postgres; tests use a small fake. */
export type AiGuardStore = {
  readCache(key: string): Promise<unknown | undefined>;
  writeCache(key: string, value: unknown, ttlMs: number): Promise<void>;
  hitRateLimit(clientKey: string, windowMs: number): Promise<RateLimitHit>;
};

export function createAiGuard(store: AiGuardStore) {
  return {
    async getAnswer<T>(question: string, compute: () => Promise<T>): Promise<T> {
      const key = aiCacheKey(question);
      const cached = await store.readCache(key);
      if (cached !== undefined) return cached as T;
      const value = await compute();
      await store.writeCache(key, value, getAiSettings().cacheTtlMs);
      return value;
    },

    async checkRateLimit(clientKey: string): Promise<RateLimitResult> {
      const { rateMax, rateWindowMs } = getAiSettings();
      const hit = await store.hitRateLimit(clientKey, rateWindowMs);
      if (hit.count <= rateMax) return { ok: true, retryAfter: 0 };
      const retryAfter = Math.max(
        1,
        Math.ceil((hit.windowStartMs + rateWindowMs - hit.nowMs) / 1000),
      );
      return { ok: false, retryAfter };
    },
  };
}
