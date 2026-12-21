import { BeeperNativeInboxProvider, useBeeperInbox, type BeeperNativeInbox } from "beeper-inbox-native";
import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { authClient } from "./auth";
import { getBeeperInboxConfig } from "./config";
import { NOTIFICATIONS_PATH, notificationPath } from "./notification-route";
import { trpc } from "./trpc";

/**
 * The in-app inbox (Beeper) for the signed-in user. Ported from KMarkets
 * (`apps/mobile/lib/notifications-inbox.tsx` there), simplified.
 *
 * Beeper's provider is mounted as a SIBLING of the app, not around it, and only while
 * the app is in the foreground: a backgrounded app should not hold a connection, and
 * unmounting a provider that wrapped the app would remount every screen. A small bridge
 * publishes its state to the context below instead.
 *
 * The session token comes from `notifications.widgetSession`, which mints it for the
 * session's own user: the app never names the subscriber.
 */

/** Realtime is the normal path; this only applies if the live connection drops. Data is metered. */
const POLL_INTERVAL_MS = 60_000;

export type InboxStatus =
  | "signed-out"
  /** This build has no Beeper project configured. */
  | "unconfigured"
  /** The API has no inbox service (development without Beeper). */
  | "unavailable"
  | "loading"
  /** The session could not be opened; `retry` is worth offering. */
  | "failed"
  | "ready";

type State = { inbox: BeeperNativeInbox | null; status: InboxStatus; retry: () => void };
const InboxContext = createContext<State>({ inbox: null, status: "signed-out", retry: () => {} });

export function useNotificationsInbox(): State {
  return useContext(InboxContext);
}

/** Opens a notification's screen, in the app. A notification without one stays in the inbox. */
export function openNotification(metadata: Record<string, unknown> | null | undefined) {
  const path = notificationPath(metadata);
  if (path !== NOTIFICATIONS_PATH) router.push(path as never);
}

function InboxBridge({ onChange }: { onChange: (inbox: BeeperNativeInbox) => void }) {
  const inbox = useBeeperInbox();
  useEffect(() => { onChange(inbox); }, [inbox, onChange]);
  return null;
}

export function NotificationsInboxProvider({ children }: { children: ReactNode }) {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id ?? null;
  const displayName = session?.user?.name || undefined;
  const config = getBeeperInboxConfig();
  const widgetSession = trpc.notifications.widgetSession.useMutation();
  const [token, setToken] = useState<{ userId: string; value: string } | null>(null);
  const [status, setStatus] = useState<InboxStatus>("signed-out");
  const [inbox, setInbox] = useState<BeeperNativeInbox | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state !== "background"));
    return () => sub.remove();
  }, []);

  // A token belongs to one account: drop it the moment the account changes.
  useEffect(() => {
    setInbox(null);
    setToken(null);
    if (!userId) { setStatus("signed-out"); return; }
    if (!config) { setStatus("unconfigured"); return; }
    let cancelled = false;
    setStatus("loading");
    widgetSession.mutateAsync()
      .then((res) => {
        if (cancelled) return;
        if (!res) { setStatus("unavailable"); return; }
        setToken({ userId, value: res.token });
        setStatus("ready");
      })
      .catch(() => { if (!cancelled) setStatus("failed"); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, Boolean(config), attempt]);

  // Coming back to the app after a failure is the likeliest moment the network is back.
  useEffect(() => {
    if (foreground && status === "failed") setAttempt((n) => n + 1);
    if (!foreground) setInbox(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foreground]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const refreshSessionToken = useCallback(async () => {
    const res = await widgetSession.mutateAsync();
    if (!res) throw new Error("inbox_unavailable");
    return res.token;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = Boolean(config && userId && token && token.userId === userId && foreground);
  const projectId = config?.projectId;
  const publishableKey = config?.publishableKey;
  const tokenValue = token?.value;

  /*
   * Load-bearing (KMarkets learned it the hard way): the bridge's `setInbox` re-renders
   * this component. Rebuilding the provider element each time (new `subscriber` object,
   * new handler) makes Beeper hand the bridge a new object, which publishes again:
   * "Maximum update depth exceeded". Keep the element memoized.
   */
  const beeper = useMemo(() => {
    if (!active || !tokenValue || !userId || !projectId || !publishableKey) return null;
    return (
      <BeeperNativeInboxProvider
        projectId={projectId}
        publishableKey={publishableKey}
        sessionToken={tokenValue}
        refreshSessionToken={refreshSessionToken}
        subscriber={{ subscriberId: userId, displayName }}
        realtime
        pollIntervalMs={POLL_INTERVAL_MS}
        onActionPress={({ item }) => { openNotification(item.metadata); return false; }}
      >
        <InboxBridge onChange={setInbox} />
      </BeeperNativeInboxProvider>
    );
  }, [active, tokenValue, userId, displayName, projectId, publishableKey, refreshSessionToken]);

  const value = useMemo<State>(() => ({ inbox: active ? inbox : null, status, retry }), [active, inbox, status, retry]);

  return (
    <InboxContext.Provider value={value}>
      {children}
      {beeper}
    </InboxContext.Provider>
  );
}
