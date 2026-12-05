import { drizzle } from "drizzle-orm/d1";
import type { D1Database } from "@cloudflare/workers-types";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/** Wrap a Cloudflare D1 binding, including Wrangler's local D1 emulator. */
export function createDb(binding: D1Database) {
  return drizzle(binding, { schema });
}

export type Db = ReturnType<typeof createDb>;
