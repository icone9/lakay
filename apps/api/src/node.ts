import "dotenv/config";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { createDb } from "@lakay/db";
import { createClient } from "@libsql/client";
import { createApp } from "./app";
import { createAuth } from "./lib/auth";
import { readConfig } from "./lib/config";
import type { Services } from "./lib/context";
import { fsStorage } from "./lib/fs-storage";

/** Node entry — local development. Opens `file:` SQLite or a remote Turso database. */
const config = readConfig(process.env);
const db = createDb(
  createClient({ url: config.DATABASE_URL, authToken: config.DATABASE_AUTH_TOKEN }),
);
const services: Services = {
  db,
  config,
  auth: createAuth(db, config),
  storage: fsStorage(resolve("uploads")),
};

const app = createApp(() => services);
const port = Number(process.env.PORT ?? 3101);

serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Lakay API on http://localhost:${info.port} (public: ${config.APP_URL})`);
});
