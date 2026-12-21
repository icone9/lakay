import { resolve } from "node:path";
import { communities, createDb, photos, users, type Db } from "@lakay/db";
import { COMMUNITIES } from "@lakay/db/communities";
import { getPlatformProxy } from "wrangler";
import { afterEach } from "vitest";
import { migrate } from "drizzle-orm/d1/migrator";
import type { Context, SessionUser } from "./lib/context";
import type { Notice, Notifier } from "./lib/notifications";
import { appRouter } from "./routers";

let dispose: (() => Promise<void>) | undefined;
let settleCurrent: (() => Promise<void>) | undefined;
afterEach(async () => {
  // Let background notices finish before their database goes away.
  await settleCurrent?.();
  settleCurrent = undefined;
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

  /** Every notice the app sent, after `settle()`; `failSends` makes the notifier throw. */
  const sent: Notice[] = [];
  const devices = { registered: [] as string[], released: [] as string[] };
  let failSends = false;
  const notifier: Notifier = {
    async send(notice) { if (failSends) throw new Error("notifier down"); sent.push(notice); },
    async registerDevice({ token }) { devices.registered.push(token); return true; },
    async unregisterDevice({ token }) { devices.released.push(token); },
    async widgetSession({ userId }) { return { token: `session-${userId}`, expiresAt: 1 }; },
  };
  const pending: Promise<unknown>[] = [];
  /** Waits for the background work (notifications) of every call so far. */
  async function settle() { while (pending.length) await Promise.all(pending.splice(0)); }
  settleCurrent = settle;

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
      notifier,
      after: (task) => { pending.push(task); },
    };
    return appRouter.createCaller(ctx);
  }

  return {
    db, makeUser, makePhoto, as, sent, devices, settle,
    setNotifierFailing: (value: boolean) => { failSends = value; },
  };
}

export type TestKit = Awaited<ReturnType<typeof testKit>>;
