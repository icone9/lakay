import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { createDb } from "./index";

/** Always local: shared with the API and Wrangler CLI, never a remote database. */
export async function localDb() {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: fileURLToPath(new URL("../../../apps/api/wrangler.jsonc", import.meta.url)),
    remoteBindings: false,
    persist: { path: fileURLToPath(new URL("../../../apps/api/.wrangler/state/v3", import.meta.url)) },
  });
  return { db: createDb(proxy.env.DB), dispose: proxy.dispose };
}
