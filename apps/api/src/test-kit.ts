import { resolve } from "node:path";
import { communities, createDb, photos, users, type Db } from "@lakay/db";
import { COMMUNITIES } from "@lakay/db/communities";
import { createClient } from "@libsql/client";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { Context, SessionUser } from "./lib/context";
import { appRouter } from "./routers";

/** A fresh in-memory database with every commune, plus helpers to act as a user. */
export async function testKit() {
  const client = createClient({ url: ":memory:" });
  const db: Db = createDb(client);
  await migrate(db, { migrationsFolder: resolve(import.meta.dirname, "../../../packages/db/migrations") });
  await db.insert(communities).values(COMMUNITIES.map((c) => ({ id: c.slug, ...c })));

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
      config: { NODE_ENV: "test", APP_URL: "http://t", AUTH_SECRET: "x", DATABASE_URL: ":memory:" },
      auth: {} as Context["auth"],
      storage: {} as Context["storage"],
      getUser: async () => user,
    };
    return appRouter.createCaller(ctx);
  }

  return { db, makeUser, makePhoto, as };
}

export type TestKit = Awaited<ReturnType<typeof testKit>>;
