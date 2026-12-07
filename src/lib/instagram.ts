import { promises as fs } from "fs";
import path from "path";
import { absoluteUrl } from "@/lib/site";
import { buildLocationShareCaption } from "@/lib/instagram-share";
import type { FilmLocation } from "@/lib/types";

const GRAPH = "https://graph.instagram.com";
const AUTH = "https://api.instagram.com";
const API_VERSION = "v21.0";

const dataDir = path.join(process.cwd(), "data");
const authPath = path.join(dataDir, "instagram-auth.json");

export type InstagramAuth = {
  userId: string;
  accessToken: string;
  /** ISO timestamp when the long-lived token expires */
  expiresAt: string;
  username?: string;
  updatedAt: string;
};

export type InstagramStatus = {
  configured: boolean;
  connected: boolean;
  userId?: string;
  username?: string;
  expiresAt?: string;
  expired?: boolean;
  appIdConfigured: boolean;
};

async function readAuth(): Promise<InstagramAuth | null> {
  try {
    const raw = await fs.readFile(authPath, "utf8");
    return JSON.parse(raw) as InstagramAuth;
  } catch {
    return null;
  }
}

async function writeAuth(auth: InstagramAuth): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(authPath, JSON.stringify(auth, null, 2), "utf8");
}

export async function clearInstagramAuth(): Promise<void> {
  try {
    await fs.unlink(authPath);
  } catch {
    /* ignore */
  }
}

function appId(): string {
  return (
    process.env.INSTAGRAM_APP_ID?.trim() ||
    process.env.NEXT_PUBLIC_INSTAGRAM_APP_ID?.trim() ||
    ""
  );
}

function appSecret(): string {
  return process.env.INSTAGRAM_APP_SECRET?.trim() || "";
}

export function isInstagramAppConfigured(): boolean {
  return Boolean(appId() && appSecret());
}

export function getInstagramOAuthUrl(state: string): string {
  const id = appId();
  if (!id) throw new Error("INSTAGRAM_APP_ID is not configured.");
  const redirectUri = absoluteUrl("/api/admin/instagram/callback");
  const scopes = [
    "instagram_business_basic",
    "instagram_business_content_publish",
  ].join(",");
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri,
    scope: scopes,
    response_type: "code",
    state,
  });
  return `${AUTH}/oauth/authorize?${params.toString()}`;
}

export async function getInstagramStatus(): Promise<InstagramStatus> {
  const configured = isInstagramAppConfigured();
  const auth = await readAuth();
  if (!auth?.accessToken) {
    return { configured, connected: false, appIdConfigured: Boolean(appId()) };
  }
  const expired = Date.parse(auth.expiresAt) <= Date.now();
  return {
    configured,
    connected: true,
    userId: auth.userId,
    username: auth.username,
    expiresAt: auth.expiresAt,
    expired,
    appIdConfigured: Boolean(appId()),
  };
}

async function exchangeCodeForShortToken(code: string): Promise<{
  access_token: string;
  user_id: number | string;
}> {
  const redirectUri = absoluteUrl("/api/admin/instagram/callback");
  const body = new URLSearchParams({
    client_id: appId(),
    client_secret: appSecret(),
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
  });
  const res = await fetch(`${AUTH}/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json()) as {
    access_token?: string;
    user_id?: number | string;
    error_message?: string;
    error_type?: string;
  };
  if (!res.ok || !data.access_token || data.user_id == null) {
    throw new Error(
      data.error_message || data.error_type || "Failed to exchange Instagram code.",
    );
  }
  return {
    access_token: data.access_token,
    user_id: data.user_id,
  };
}

async function exchangeForLongLivedToken(shortToken: string): Promise<{
  access_token: string;
  expires_in: number;
}> {
  const params = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: appSecret(),
    access_token: shortToken,
  });
  const res = await fetch(`${GRAPH}/access_token?${params.toString()}`);
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!res.ok || !data.access_token || !data.expires_in) {
    throw new Error(data.error?.message || "Failed to get long-lived Instagram token.");
  }
  return { access_token: data.access_token, expires_in: data.expires_in };
}

async function fetchIgUser(
  userId: string,
  accessToken: string,
): Promise<{ id: string; username?: string }> {
  const params = new URLSearchParams({
    fields: "id,username",
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH}/${API_VERSION}/${userId}?${params.toString()}`);
  const data = (await res.json()) as {
    id?: string;
    username?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || "Failed to load Instagram user.");
  }
  return { id: data.id, username: data.username };
}

export async function completeInstagramOAuth(code: string): Promise<InstagramAuth> {
  if (!isInstagramAppConfigured()) {
    throw new Error("Instagram app id/secret are not configured.");
  }
  const short = await exchangeCodeForShortToken(code);
  const long = await exchangeForLongLivedToken(short.access_token);
  const userId = String(short.user_id);
  const profile = await fetchIgUser(userId, long.access_token).catch(() => ({
    id: userId,
    username: undefined as string | undefined,
  }));
  const auth: InstagramAuth = {
    userId: profile.id,
    accessToken: long.access_token,
    expiresAt: new Date(Date.now() + long.expires_in * 1000).toISOString(),
    username: profile.username,
    updatedAt: new Date().toISOString(),
  };
  await writeAuth(auth);
  return auth;
}

/** Refresh long-lived token (must be ≥24h old and not expired). */
export async function refreshInstagramToken(): Promise<InstagramAuth> {
  const auth = await readAuth();
  if (!auth?.accessToken) throw new Error("Instagram is not connected.");
  const params = new URLSearchParams({
    grant_type: "ig_refresh_token",
    access_token: auth.accessToken,
  });
  const res = await fetch(`${GRAPH}/refresh_access_token?${params.toString()}`);
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!res.ok || !data.access_token || !data.expires_in) {
    throw new Error(data.error?.message || "Failed to refresh Instagram token.");
  }
  const next: InstagramAuth = {
    ...auth,
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await writeAuth(next);
  return next;
}

async function requireAuth(): Promise<InstagramAuth> {
  const auth = await readAuth();
  if (!auth?.accessToken) throw new Error("Instagram is not connected.");
  if (Date.parse(auth.expiresAt) <= Date.now()) {
    throw new Error("Instagram token expired. Reconnect or refresh.");
  }
  return auth;
}

type ContainerStatus = {
  id: string;
  status_code?: string;
  status?: string;
  error?: { message?: string };
};

async function waitForContainer(
  creationId: string,
  accessToken: string,
  attempts = 20,
): Promise<void> {
  for (let i = 0; i < attempts; i += 1) {
    const params = new URLSearchParams({
      fields: "status_code,status",
      access_token: accessToken,
    });
    const res = await fetch(
      `${GRAPH}/${API_VERSION}/${creationId}?${params.toString()}`,
    );
    const data = (await res.json()) as ContainerStatus;
    if (!res.ok) {
      throw new Error(data.error?.message || "Failed to check media container.");
    }
    if (data.status_code === "FINISHED" || data.status === "FINISHED") return;
    if (data.status_code === "ERROR" || data.status === "ERROR") {
      throw new Error("Instagram media container failed to process.");
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Timed out waiting for Instagram media container.");
}

export async function publishLocationImage(input: {
  location: FilmLocation;
  caption?: string;
  locationPageId?: string;
}): Promise<{ mediaId: string; caption: string }> {
  const auth = await requireAuth();
  const imageUrl = input.location.imageUrl?.trim();
  if (!imageUrl) throw new Error("Location has no public imageUrl to publish.");

  const caption =
    input.caption?.trim() || buildLocationShareCaption(input.location);

  const createParams = new URLSearchParams({
    image_url: imageUrl,
    caption,
    access_token: auth.accessToken,
  });
  if (input.locationPageId?.trim()) {
    createParams.set("location_id", input.locationPageId.trim());
  }

  const createRes = await fetch(
    `${GRAPH}/${API_VERSION}/${auth.userId}/media?${createParams.toString()}`,
    { method: "POST" },
  );
  const createData = (await createRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createData.id) {
    throw new Error(createData.error?.message || "Failed to create Instagram media.");
  }

  await waitForContainer(createData.id, auth.accessToken);

  const publishParams = new URLSearchParams({
    creation_id: createData.id,
    access_token: auth.accessToken,
  });
  const publishRes = await fetch(
    `${GRAPH}/${API_VERSION}/${auth.userId}/media_publish?${publishParams.toString()}`,
    { method: "POST" },
  );
  const publishData = (await publishRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!publishRes.ok || !publishData.id) {
    throw new Error(publishData.error?.message || "Failed to publish Instagram media.");
  }

  return { mediaId: publishData.id, caption };
}

/** Store a long-lived token pasted from the Meta App Dashboard (no OAuth). */
export async function storeManualInstagramToken(input: {
  accessToken: string;
  userId: string;
  expiresInSeconds?: number;
  username?: string;
}): Promise<InstagramAuth> {
  const accessToken = input.accessToken.trim();
  const userId = input.userId.trim();
  if (!accessToken || !userId) {
    throw new Error("accessToken and userId are required.");
  }
  const profile = await fetchIgUser(userId, accessToken).catch(() => ({
    id: userId,
    username: input.username,
  }));
  const expiresIn = input.expiresInSeconds ?? 60 * 24 * 60 * 60;
  const auth: InstagramAuth = {
    userId: profile.id,
    accessToken,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    username: profile.username || input.username,
    updatedAt: new Date().toISOString(),
  };
  await writeAuth(auth);
  return auth;
}
