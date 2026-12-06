import { readFileSync, writeFileSync, existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const usersPath = path.join(__dirname, "..", "data", "users.json");

const ADMIN_EMAIL = "admin@mapofscenes.local";
const ADMIN_PASSWORD = "admin12345";
const ADMIN_NAME = "Map of Scenes Admin";

const users = existsSync(usersPath)
  ? JSON.parse(readFileSync(usersPath, "utf8"))
  : [];

const existing = users.find((u) => u.email === ADMIN_EMAIL);
if (existing) {
  existing.role = "admin";
  existing.name = existing.name || ADMIN_NAME;
  existing.passwordHash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  console.log(`Updated existing admin: ${ADMIN_EMAIL}`);
} else {
  users.push({
    id: `user-${randomBytes(8).toString("hex")}`,
    email: ADMIN_EMAIL,
    name: ADMIN_NAME,
    passwordHash: bcrypt.hashSync(ADMIN_PASSWORD, 10),
    role: "admin",
    createdAt: new Date().toISOString(),
  });
  console.log(`Created admin: ${ADMIN_EMAIL}`);
}

writeFileSync(usersPath, `${JSON.stringify(users, null, 2)}\n`, "utf8");
console.log(`Password: ${ADMIN_PASSWORD}`);
