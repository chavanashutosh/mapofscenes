const memory = new Map<string, { value: unknown; expires: number }>();

/**
 * Short TTL cache for map API hot paths. Single-container Dokploy uses memory;
 * set REDIS_URL later for a shared layer without changing call sites.
 */
export async function getCached<T>(
  key: string,
  ttlMs: number,
  compute: () => Promise<T>,
): Promise<T> {
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  const value = await compute();
  memory.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}