import { BeeperClient } from "beeper-sdk";
import type { Config } from "./config";

/**
 * Notifications: the in-app inbox and push, through Beeper. Ported from KMarkets
 * (`apps/api/src/lib/beeper.ts` there); see docs/BEEPER_NOTIFICATIONS_PLAN.md.
 *
 * Sign-in codes are NOT notifications: they stay on SMS (`sms.ts`).
 *
 * Without Beeper keys outside production, notices are printed to the server log, the
 * same way sign-in codes are, so development needs no account anywhere. Production
 * refuses to start without the keys (`config.ts`).
 */

export type Notice = {
  /** Stable machine name, e.g. `cleanup_verified`. Routes taps on the phone. */
  kind: string;
  /** User IDs. Beeper creates a subscriber the first time it sees one. */
  recipients: string[];
  title: string;
  body: string;
  /** In-app path the notification opens, e.g. `/cleanup/abc`. Never an external URL. */
  path: `/${string}`;
  /** Extra string fields for the phone (ids), alongside `kind` and `url`. */
  data?: Record<string, string>;
  /** Beeper drops a repeat with the same key, so a retried request never notifies twice. */
  key: string;
  /** Android notification channel the phone created for this kind. */
  androidChannel?: "cleanups";
};

export type PushPlatform = "android" | "ios" | "web";

export interface Notifier {
  send(notice: Notice): Promise<void>;
  /** True once the delivery service accepted the token for this user. */
  registerDevice(input: { userId: string; token: string; platform: PushPlatform; deviceName?: string }): Promise<boolean>;
  unregisterDevice(input: { userId: string; token: string }): Promise<void>;
  /** A short-lived inbox token for this user, or null when there is no inbox service. */
  widgetSession(input: { userId: string; name?: string }): Promise<{ token: string; expiresAt: number } | null>;
}

const TIMEOUT_MS = 5_000;
const WIDGET_SESSION_TTL_SECONDS = 60 * 60;

export function createNotifier(config: Config): Notifier {
  const { BEEPER_PROJECT_ID: projectId, BEEPER_SERVER_KEY: apiKey } = config;
  if (!projectId || !apiKey) {
    if (config.NODE_ENV === "production") throw new Error("Notifications are not configured");
    return consoleNotifier;
  }
  const baseUrl = apiBaseUrl(config.BEEPER_BASE_URL);
  return beeperNotifier(new BeeperClient({
    ...(baseUrl ? { baseUrl } : {}),
    projectId,
    apiKey,
    fetcher: beeperFetch,
  }));
}

export function beeperNotifier(client: BeeperClient): Notifier {
  return {
    async send(notice) {
      try {
        await client.triggerNotification({
          channels: ["in_app", "push"],
          category: "transactional",
          subscriberIds: notice.recipients,
          variables: { subject: notice.title, message: notice.body },
          // Phones read the tap target from `metadata`; every value is a string.
          metadata: { ...notice.data, kind: notice.kind, url: notice.path },
          actionUrl: notice.path,
          idempotencyKey: notice.key,
          ...(notice.androidChannel ? { push: { androidChannelId: notice.androidChannel } } : {}),
        });
      } catch (error) {
        if (!acceptedButUnreadable(error)) throw error;
        // A 2xx is an acceptance: never report it as failed, or someone resends it.
        console.warn("[notify] accepted (2xx) but the reply was unreadable");
      }
    },
    async registerDevice({ userId, token, platform, deviceName }) {
      try {
        await client.registerPushDevice({
          subscriberId: userId,
          pushToken: token,
          platform,
          ...(deviceName ? { deviceLabel: deviceName } : {}),
        });
        return true;
      } catch (error) {
        console.error("[notify] device registration failed", errorMessage(error));
        return false;
      }
    },
    async unregisterDevice({ userId, token }) {
      try {
        await client.unregisterPushDevice({ subscriberId: userId, pushToken: token });
      } catch (error) {
        // Beeper drops the device when FCM next reports it, or when someone else signs in on it.
        console.error("[notify] device release failed", errorMessage(error));
      }
    },
    async widgetSession({ userId, name }) {
      const session = await client.createWidgetSession({
        subscriberId: userId,
        ttlSeconds: WIDGET_SESSION_TTL_SECONDS,
        ...(name ? { profile: { displayName: name } } : {}),
      });
      return { token: session.widgetSessionToken, expiresAt: session.expiresAt };
    },
  };
}

/** Development without Beeper: print what would have been sent. */
export const consoleNotifier: Notifier = {
  async send(n) {
    console.log(`\n🔔 ${n.kind} → ${n.recipients.length} user(s): ${n.title} · ${n.body} (${n.path})\n`);
  },
  async registerDevice() { return true; },
  async unregisterDevice() {},
  async widgetSession() { return null; },
};

/** What a request needs to send notices: the notifier, and a way to finish after the response. */
export type NotifyContext = {
  notifier?: Notifier;
  /** Keeps work alive after the response (Workers' `waitUntil`). */
  after?: (task: Promise<unknown>) => void;
};

/**
 * Sends notices in the background. Never throws and never delays the response: a
 * notification failure must not fail, or slow down, the action that caused it.
 * `build` runs in the background too, so its database reads cost the request nothing.
 */
export function notify(ctx: NotifyContext, build: () => Promise<Notice[]>): void {
  const notifier = ctx.notifier;
  if (!notifier) return;
  const task = (async () => {
    for (const notice of await build()) {
      const recipients = [...new Set(notice.recipients.filter(Boolean))];
      if (recipients.length === 0) continue;
      try {
        await notifier.send({ ...notice, recipients });
      } catch (error) {
        console.error(`[notify] ${notice.kind} failed`, errorMessage(error));
      }
    }
  })().catch((error) => console.error("[notify] could not prepare notices", errorMessage(error)));
  if (ctx.after) ctx.after(task);
}

/**
 * `beeper.iconeht.com` is the DASHBOARD: pointed there, every call answers with HTML and
 * fails without a clear cause. The SDK's default is the API, so ignore that value.
 */
export function apiBaseUrl(configured: string | undefined): string | undefined {
  const value = configured?.trim();
  if (!value) return undefined;
  let hostname: string;
  try {
    hostname = new URL(value).hostname;
  } catch {
    console.warn("[notify] ignoring BEEPER_BASE_URL: not a URL");
    return undefined;
  }
  if (/^(www\.)?beeper\.iconeht\.com$/i.test(hostname)) {
    console.warn("[notify] ignoring BEEPER_BASE_URL: that is the dashboard, not the API");
    return undefined;
  }
  return value;
}

/**
 * A BOUND fetch with a deadline. The SDK calls `this.fetcher(...)`, which detaches a bare
 * `fetch` from `globalThis` and throws "Illegal invocation" on Workers (never on Node).
 * It also sets no timeout, so a stalled Beeper would hold the request open.
 */
const beeperFetch: typeof fetch = (input, init) =>
  globalThis.fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) });

/** Beeper answered 2xx with a body the SDK could not parse: it was sent. */
export function acceptedButUnreadable(error: unknown): boolean {
  const e = error as { status?: unknown; message?: unknown } | null;
  return !!e && typeof e.status === "number" && e.status >= 200 && e.status < 300
    && typeof e.message === "string" && e.message.includes("non-JSON");
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
