import { createDb } from "@lakay/db";
import { createApp } from "./app";
import { createAuth } from "./lib/auth";
import { readConfig } from "./lib/config";
import { createNotifier } from "./lib/notifications";
import { createPayments } from "./lib/payments";
import { type PhotoBucket, r2Storage } from "./lib/storage";

type Env = Record<string, unknown> & {
  DB: D1Database;
  PHOTOS: R2Bucket & PhotoBucket;
  RECEIPTS?: R2Bucket & PhotoBucket;
};

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    let config;
    try {
      config = readConfig(env);
      if (!env.DB || !env.PHOTOS || (config.NODE_ENV === "production" && !env.RECEIPTS)) throw new Error("Required storage bindings are missing");
    } catch {
      // Never log environment values, OTPs, secrets, or private storage identifiers.
      console.error("Lakay API configuration is incomplete");
      return new Response(JSON.stringify({ ok: false }), { status: 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
    const db = createDb(env.DB);
    const services = { db, config, auth: createAuth(db, config), storage: r2Storage(env.PHOTOS), receiptStorage: env.RECEIPTS ? r2Storage(env.RECEIPTS) : undefined, notifier: createNotifier(config), payments: createPayments(config) };
    return createApp(() => services).fetch(request, env, ctx);
  },
};
