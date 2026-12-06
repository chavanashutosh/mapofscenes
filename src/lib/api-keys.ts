import { createHash, randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type { FilmLocation } from "./types";

export type ApiKeyRecord = {
  id: string;
  keyHash: string;
  keyPrefix: string;
  label: string;
  email: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  status: "active" | "revoked";
  createdAt: string;
  lastUsedAt?: string;
};

export type RateBucket = {
  keyId: string;
  windowStart: string;
  count: number;
};

const dataDir = path.join(process.cwd(), "data");
const apiKeysPath = path.join(dataDir, "api-keys.json");
const ratePath = path.join(dataDir, "api-rate.json");

const RATE_LIMIT_PER_HOUR = 600;
const FREE_SAMPLE_SIZE = 20;

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(filePath: string, value: T): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

function hashKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function getFreeSampleSize(): number {
  return FREE_SAMPLE_SIZE;
}

export async function listApiKeys(): Promise<ApiKeyRecord[]> {
  return readJson<ApiKeyRecord[]>(apiKeysPath, []);
}

export async function createApiKey(input: {
  email: string;
  label?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
}): Promise<{ record: ApiKeyRecord; rawKey: string }> {
  const rawKey = `ra_${randomBytes(24).toString("hex")}`;
  const record: ApiKeyRecord = {
    id: `key-${randomBytes(8).toString("hex")}`,
    keyHash: hashKey(rawKey),
    keyPrefix: rawKey.slice(0, 10),
    label: input.label?.trim() || "Agent Access",
    email: input.email.trim().toLowerCase(),
    stripeCustomerId: input.stripeCustomerId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    status: "active",
    createdAt: new Date().toISOString(),
  };

  const keys = await listApiKeys();
  keys.push(record);
  await writeJson(apiKeysPath, keys);
  return { record, rawKey };
}

export async function findActiveKeyByRaw(
  rawKey: string | null | undefined,
): Promise<ApiKeyRecord | null> {
  if (!rawKey?.trim()) return null;
  const hash = hashKey(rawKey.trim());
  const keys = await listApiKeys();
  const match = keys.find((k) => k.keyHash === hash && k.status === "active");
  return match ?? null;
}

export async function touchApiKey(id: string): Promise<void> {
  const keys = await listApiKeys();
  const index = keys.findIndex((k) => k.id === id);
  if (index < 0) return;
  keys[index] = { ...keys[index], lastUsedAt: new Date().toISOString() };
  await writeJson(apiKeysPath, keys);
}

export async function revokeApiKey(id: string): Promise<void> {
  const keys = await listApiKeys();
  const next = keys.map((k) =>
    k.id === id ? { ...k, status: "revoked" as const } : k,
  );
  await writeJson(apiKeysPath, next);
}

export async function findKeyByStripeSubscription(
  subscriptionId: string,
): Promise<ApiKeyRecord | null> {
  const keys = await listApiKeys();
  return (
    keys.find(
      (k) =>
        k.stripeSubscriptionId === subscriptionId && k.status === "active",
    ) ?? null
  );
}

export async function checkRateLimit(
  keyId: string,
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const buckets = await readJson<RateBucket[]>(ratePath, []);
  const fresh = buckets.filter(
    (b) => now - new Date(b.windowStart).getTime() < windowMs,
  );
  let bucket = fresh.find((b) => b.keyId === keyId);
  if (!bucket) {
    bucket = {
      keyId,
      windowStart: new Date(now).toISOString(),
      count: 0,
    };
    fresh.push(bucket);
  }

  if (bucket.count >= RATE_LIMIT_PER_HOUR) {
    const elapsed = now - new Date(bucket.windowStart).getTime();
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - elapsed) / 1000));
    await writeJson(ratePath, fresh);
    return { ok: false, retryAfterSec };
  }

  bucket.count += 1;
  await writeJson(ratePath, fresh);
  return { ok: true };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function toPublicLocation(location: FilmLocation) {
  return {
    id: location.id,
    name: location.name,
    title: location.title,
    kind: location.kind,
    year: location.year ?? null,
    lat: location.lat,
    lng: location.lng,
    country: location.country,
    summary: location.summary,
    imageUrl: location.imageUrl,
    imageCredit: location.imageCredit ?? null,
    imageLicence: location.imageLicence ?? null,
    posterUrl: location.posterUrl ?? null,
    wikipediaUrls: location.wikipediaUrls ?? [],
    sourceUrls: location.sourceUrls ?? [],
    canonicalUrl: `/locations/${location.id}`,
    markdownUrl: `/locations/${location.id}.md`,
  };
}

export { RATE_LIMIT_PER_HOUR };
