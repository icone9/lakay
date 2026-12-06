import type { Db } from "@lakay/db";
import type { Auth } from "./auth";
import type { Config } from "./config";
import type { Storage } from "./storage";

/** What one host (Node or Workers) provides to the app. Built once per process/isolate. */
export type Services = {
  db: Db;
  auth: Auth;
  config: Config;
  storage: Storage;
  /** Dedicated non-public storage; receipts never share the public photo bucket. */
  receiptStorage?: Storage;
};

export type SessionUser = {
  id: string;
  name: string;
  communityId: string | null;
  role: string;
  banned: boolean;
};

export type Context = Services & {
  /** Resolved lazily and at most once per request. */
  getUser: () => Promise<SessionUser | null>;
};

export function createContext(services: Services, headers: Headers): Context {
  let userPromise: Promise<SessionUser | null> | undefined;
  return {
    ...services,
    getUser: () =>
      (userPromise ??= services.auth.api
        .getSession({ headers })
        .then((session) => (session ? toSessionUser(session.user) : null))),
  };
}

function toSessionUser(user: Record<string, unknown>): SessionUser {
  return {
    id: String(user.id),
    name: String(user.name ?? ""),
    communityId: (user.communityId as string | null | undefined) ?? null,
    role: String(user.role ?? "user"),
    banned: Boolean(user.banned),
  };
}
