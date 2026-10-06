import { createDb } from "@lakay/db";
import { createClient } from "@libsql/client/web";
import { createApp } from "./app";
import { createAuth } from "./lib/auth";
import { readConfig } from "./lib/config";
import type { Services } from "./lib/context";
import { type PhotoBucket, r2Storage } from "./lib/storage";

type Env = Record<string, unknown> & { PHOTOS: R2Bucket & PhotoBucket };

/**
 * Cloudflare Workers entry. The libSQL web client talks HTTP to Turso, so it holds no
 * socket between requests and is safe to build once per isolate.
 */
let services: Services | undefined;
let app: ReturnType<typeof createApp> | undefined;

function servicesFor(env: Env): Services {
  if (services) return services;
  const config = readConfig(env);
  const db = createDb(
    createClient({ url: config.DATABASE_URL, authToken: config.DATABASE_AUTH_TOKEN }),
  );
  services = { db, config, auth: createAuth(db, config), storage: r2Storage(env.PHOTOS) };
  return services;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const s = servicesFor(env);
    app ??= createApp(() => s);
    return app.fetch(request, env, ctx);
  },
};
