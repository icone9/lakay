import { resolve } from "node:path";
import { communities, createDb, photos, users, type Db } from "@lakay/db";
import { COMMUNITIES } from "@lakay/db/communities";
import { getPlatformProxy } from "wrangler";
import { afterEach } from "vitest";
import { migrate } from "drizzle-orm/d1/migrator";
import type { Context, SessionUser } from "./lib/context";
import { appRouter } from "./routers";

let dispose: (() => Promise<void>) | undefined;
afterEach(async () => {
  await dispose?.();
  dispose = undefined;
});

/** A fresh in-memory database with every commune, plus helpers to act as a user. */
export async function testKit() {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: resolve(import.meta.dirname, "../wrangler.jsonc"),
    persist: false,
    remoteBindings: false,
  });
  dispose = proxy.dispose;
  const db: Db = createDb(proxy.env.DB);
  await migrate(db, { migrationsFolder: resolve(import.meta.dirname, "../../../packages/db/migrations") });
  const [first, ...rest] = COMMUNITIES.map((c) =>
    db.insert(communities).values({ id: c.slug, ...c }),
  );
  if (first) await db.batch([first, ...rest]);

  let photoSeq = 0;
  let userSeq = 0;

  async function makeUser(name: string, role = "user"): Promise<SessionUser> {
    const [u] = await db
      .insert(users)
      .values({ name, email: `${name}-${++userSeq}@test`, communityId: "delmas", role })
      .returning();
    return { id: u!.id, name, communityId: "delmas", role, banned: false };
  }

  async function makePhoto(userId: string) {
    const [p] = await db
      .insert(photos)
      .values({ userId, key: `k${++photoSeq}`, sha256: `h${photoSeq}` })
      .returning();
    return p!.id;
  }

  function as(user: SessionUser | null) {
    const ctx: Context = {
      db,
      config: { NODE_ENV: "test", APP_URL: "http://t", AUTH_SECRET: "x" },
      auth: {} as Context["auth"],
      storage: {} as Context["storage"],
      getUser: async () => user,
    };
    return appRouter.createCaller(ctx);
  }

  return { db, makeUser, makePhoto, as };
}

export type TestKit = Awaited<ReturnType<typeof testKit>>;
