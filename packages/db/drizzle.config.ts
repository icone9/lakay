import type { Config } from "drizzle-kit";

// Generate SQLite SQL; Wrangler applies it to local or remote D1.
export default {
  schema: "./src/schema.ts",
  out: "./migrations",
  dialect: "sqlite",
  verbose: true,
  strict: true,
} satisfies Config;
