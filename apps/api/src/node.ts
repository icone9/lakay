import "dotenv/config";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { createDb } from "@lakay/db";
import { getPlatformProxy } from "wrangler";
import { createApp } from "./app";
import { createAuth } from "./lib/auth";
import { readConfig } from "./lib/config";
import type { Services } from "./lib/context";
import { fsStorage } from "./lib/fs-storage";
import { createNotifier } from "./lib/notifications";
import { createPayments } from "./lib/payments";

/** Node development server using Wrangler's persistent local D1 database. */
const config = readConfig(process.env);
const proxy = await getPlatformProxy<{ DB: D1Database }>({ remoteBindings: false });
const db = createDb(proxy.env.DB);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => { void proxy.dispose().finally(() => process.exit(0)); });
}
const services: Services = {
  db,
  config,
  auth: createAuth(db, config),
  storage: fsStorage(resolve("uploads")),
  receiptStorage: fsStorage(resolve("private-receipts")),
  notifier: createNotifier(config),
  payments: createPayments(config),
};

const app = createApp(() => services);
const port = Number(process.env.PORT ?? 3101);

serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Lakay API on http://localhost:${info.port} (public: ${config.APP_URL})`);
});
