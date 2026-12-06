import { createDb } from "@lakay/db";
import { createApp } from "./app";
import { createAuth } from "./lib/auth";
import { readConfig } from "./lib/config";
import { type PhotoBucket, r2Storage } from "./lib/storage";

type Env = Record<string, unknown> & {
  DB: D1Database;
  PHOTOS: R2Bucket & PhotoBucket;
  RECEIPTS?: R2Bucket & PhotoBucket;
};

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const config = readConfig(env);
    const db = createDb(env.DB);
    const services = { db, config, auth: createAuth(db, config), storage: r2Storage(env.PHOTOS), receiptStorage: env.RECEIPTS ? r2Storage(env.RECEIPTS) : undefined };
    return createApp(() => services).fetch(request, env, ctx);
  },
};
