import { resolve } from "node:path";
import dotenv from "dotenv";
import type { Config } from "drizzle-kit";

// The API owns the credentials; the schema lives here. Paths are relative to this
// package, which is where the db:* scripts run (drizzle-kit has no import.meta).
dotenv.config({ path: resolve("../../apps/api/.env") });

/** `file:./local.db` in apps/api/.env is relative to the API, not to this package. */
function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? "file:./local.db";
  if (!url.startsWith("file:")) return url;
  return `file:${resolve("../../apps/api", url.slice(5))}`;
}

export default {
  schema: "./src/schema.ts",
  out: "./migrations",
  dialect: "turso",
  verbose: true,
  strict: true,
  dbCredentials: {
    url: databaseUrl(),
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  },
} satisfies Config;
