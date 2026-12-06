import { createHash, randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { PublicUser, UserRole } from "./types";

export type { PublicUser, UserRole };

export type StoredUser = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
};

export type SessionRecord = {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
};

const SESSION_COOKIE = "mapofscenes_session";
const SESSION_DAYS = 14;
const BCRYPT_ROUNDS = 10;

const dataDir = path.join(process.cwd(), "data");
const usersPath = path.join(dataDir, "users.json");
const sessionsPath = path.join(dataDir, "sessions.json");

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

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeRole(role: unknown): UserRole {
  return role === "admin" ? "admin" : "user";
}

function toPublic(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: normalizeRole(user.role),
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function getUsers(): Promise<StoredUser[]> {
  const users = await readJson<StoredUser[]>(usersPath, []);
  return users.map((u) => ({ ...u, role: normalizeRole(u.role) }));
}

async function getSessions(): Promise<SessionRecord[]> {
  return readJson<SessionRecord[]>(sessionsPath, []);
}

export async function listPublicUsers(): Promise<PublicUser[]> {
  const users = await getUsers();
  return users.map(toPublic);
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = normalizeEmail(email);
  const users = await getUsers();
  return users.find((u) => u.email === normalized) ?? null;
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
}): Promise<{ user: PublicUser } | { error: string }> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const password = input.password;

  if (!email || !email.includes("@") || email.length > 200) {
    return { error: "Enter a valid email address." };
  }
  if (!name || name.length < 2 || name.length > 80) {
    return { error: "Name must be between 2 and 80 characters." };
  }
  if (!password || password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    return { error: "An account with that email already exists." };
  }

  const users = await getUsers();
  const user: StoredUser = {
    id: `user-${randomBytes(8).toString("hex")}`,
    email,
    name,
    passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    role: "user",
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  await writeJson(usersPath, users);
  return { user: toPublic(user) };
}

export async function verifyLogin(input: {
  email: string;
  password: string;
}): Promise<{ user: PublicUser } | { error: string }> {
  const user = await findUserByEmail(input.email);
  if (!user) {
    return { error: "Invalid email or password." };
  }
  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) {
    return { error: "Invalid email or password." };
  }
  return { user: toPublic(user) };
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const sessions = await getSessions();
  const pruned = sessions.filter((s) => new Date(s.expiresAt) > now);
  pruned.push({
    tokenHash: hashToken(token),
    userId,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  });
  await writeJson(sessionsPath, pruned);
  return token;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  const hash = hashToken(token);
  const sessions = await getSessions();
  const next = sessions.filter((s) => s.tokenHash !== hash);
  await writeJson(sessionsPath, next);
}

export async function getUserFromToken(
  token: string | undefined,
): Promise<PublicUser | null> {
  if (!token) return null;
  const hash = hashToken(token);
  const now = new Date();
  const sessions = await getSessions();
  const session = sessions.find(
    (s) => s.tokenHash === hash && new Date(s.expiresAt) > now,
  );
  if (!session) return null;

  const users = await getUsers();
  const user = users.find((u) => u.id === session.userId);
  return user ? toPublic(user) : null;
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  return getUserFromToken(token);
}

export async function requireAdmin(): Promise<PublicUser | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return user;
}

export async function deleteUser(
  userId: string,
  actorId: string,
): Promise<{ ok: true } | { error: string }> {
  const users = await getUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) return { error: "User not found." };
  if (target.id === actorId) return { error: "You cannot delete your own account." };

  if (normalizeRole(target.role) === "admin") {
    const adminCount = users.filter((u) => normalizeRole(u.role) === "admin").length;
    if (adminCount <= 1) {
      return { error: "Cannot delete the last admin." };
    }
  }

  const nextUsers = users.filter((u) => u.id !== userId);
  await writeJson(usersPath, nextUsers);

  const sessions = await getSessions();
  await writeJson(
    sessionsPath,
    sessions.filter((s) => s.userId !== userId),
  );

  return { ok: true };
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  await destroySession(token);
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export { SESSION_COOKIE };
