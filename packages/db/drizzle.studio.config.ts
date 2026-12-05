import { resolve } from "node:path";
import dotenv from "dotenv";
import type { Config } from "drizzle-kit";

dotenv.config({ path: resolve("../../apps/api/.env") });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} in apps/api/.env to use remote D1 Studio`);
  return value;
}

export default {
  schema: "./src/schema.ts",
  dialect: "sqlite",
  driver: "d1-http",
  dbCredentials: {
    accountId: required("CLOUDFLARE_ACCOUNT_ID"),
    databaseId: required("CLOUDFLARE_DATABASE_ID"),
    token: required("CLOUDFLARE_D1_TOKEN"),
  },
} satisfies Config;
