import { drizzle } from "drizzle-orm/libsql";
import type { Client } from "@libsql/client";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/**
 * Wraps a libSQL client. The caller picks the client build: `@libsql/client/web` on
 * Workers (HTTP only), `@libsql/client` on Node (which also opens `file:` databases
 * for local development).
 */
export function createDb(client: Client) {
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
