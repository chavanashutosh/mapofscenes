import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pgSql?: ReturnType<typeof postgres>;
};

function connectionString(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is required. Start Postgres (see docker-compose.yml) and set DATABASE_URL in .env.local.",
    );
  }
  return url;
}

function getSql() {
  if (!globalForDb.pgSql) {
    globalForDb.pgSql = postgres(connectionString(), {
      max: 10,
      idle_timeout: 20,
      prepare: false,
    });
  }
  return globalForDb.pgSql;
}

export function getDb() {
  return drizzle(getSql(), { schema });
}

export type Db = ReturnType<typeof getDb>;
