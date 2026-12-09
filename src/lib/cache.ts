const memory = new Map<string, { value: unknown; expires: number }>();

type RedisRestConfig = { url: string; token: string };

function redisRestConfig(): RedisRestConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return { url: url.replace(/\/$/, ""), token };
  return null;
}

async function redisGet(key: string): Promise<string | null> {
  const cfg = redisRestConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    return data.result ?? null;
  } catch {
    return null;
  }
}

async function redisSet(key: string, value: string, ttlMs: number): Promise<void> {
  const cfg = redisRestConfig();
  if (!cfg) return;
  try {
    const ex = Math.max(1, Math.ceil(ttlMs / 1000));
    await fetch(`${cfg.url}/set/${encodeURIComponent(key)}/${encodeURIComponent(value)}?EX=${ex}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
  } catch {
    /* fallback to memory only */
  }
}

/**
 * Short TTL cache for map API hot paths. Uses Upstash REST when configured;
 * otherwise in-process memory (single container).
 */
export async function getCached<T>(
  key: string,
  ttlMs: number,
  compute: () => Promise<T>,
): Promise<T> {
  const memHit = memory.get(key);
  if (memHit && memHit.expires > Date.now()) return memHit.value as T;

  const redisRaw = await redisGet(key);
  if (redisRaw) {
    try {
      const parsed = JSON.parse(redisRaw) as T;
      memory.set(key, { value: parsed, expires: Date.now() + ttlMs });
      return parsed;
    } catch {
      /* corrupt entry */
    }
  }

  const value = await compute();
  memory.set(key, { value, expires: Date.now() + ttlMs });
  void redisSet(key, JSON.stringify(value), ttlMs);
  return value;
}