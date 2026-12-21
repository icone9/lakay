import { router, useRootNavigationState } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { authClient } from "~/lib/auth";
import { isServerNotification, notificationPath } from "~/lib/notification-route";
import {
  currentPushToken, notificationData, Notifications, onPushPermissionGranted, pushSupported, readPendingRelease, readPushRecord,
  writePendingRelease, writePushRecord,
} from "~/lib/push";
import { pushChanges } from "~/lib/push-plan";
import { trpc } from "~/lib/trpc";

let queue: Promise<unknown> = Promise.resolve();
/** One sync at a time: two overlapping runs could register and release the same token. */
function serial(work: () => Promise<void>) {
  queue = queue.catch(() => undefined).then(work);
  return queue;
}

/**
 * Keeps this phone's push registration in step with the signed-in account, and opens
 * the right screen when a server notification is tapped. Mount once, inside the API
 * provider. It never asks for permission: screens do that from a user action
 * (`requestPushPermission`), and this picks the token up when the app comes back.
 */
export function PushSync() {
  const session = authClient.useSession();
  const userId = session.data?.user.id ?? null;
  const register = trpc.notifications.registerDevice.useMutation();
  const release = trpc.notifications.releaseDevice.useMutation();
  const calls = useRef({ register, release });
  calls.current = { register, release };
  const [tick, setTick] = useState(0);

  // Again when the app returns (permission may have been granted in settings) and when
  // Firebase rotates the token.
  useEffect(() => {
    if (!pushSupported) return;
    const app = AppState.addEventListener("change", (state) => { if (state === "active") setTick((n) => n + 1); });
    const rotation = Notifications.addPushTokenListener(() => setTick((n) => n + 1));
    const granted = onPushPermissionGranted(() => setTick((n) => n + 1));
    return () => { app.remove(); rotation.remove(); granted(); };
  }, []);

  useEffect(() => {
    if (!pushSupported || session.isPending) return;
    void serial(async () => {
      const { register, release } = calls.current;
      const releaseToken = async (token: string) => {
        try { await release.mutateAsync({ token }); await writePendingRelease(null); }
        catch { await writePendingRelease(token); }
      };

      const pending = await readPendingRelease();
      if (pending) await releaseToken(pending);

      const previous = await readPushRecord();
      if (!userId) {
        // Signed out: this phone must stop receiving the old account's notifications.
        if (previous) { await writePushRecord(null); await releaseToken(previous.token); }
        return;
      }
      const token = await currentPushToken();
      if (!token) return; // No permission or no Firebase: keep what the server has.

      const changes = pushChanges(previous, { userId, token });
      if (changes.release) await releaseToken(changes.release);
      if (!changes.register) return;
      try {
        const { confirmed } = await register.mutateAsync({ token, platform: "android" });
        // Remembered only once confirmed, so a failure is retried at the next start.
        await writePushRecord(confirmed ? changes.register : null);
      } catch {
        await writePushRecord(null);
      }
    }).catch((error) => console.warn("Push sync failed", error));
  }, [userId, session.isPending, tick]);

  return <PushTaps />;
}

/** Opens the screen a tapped server notification is about. */
function PushTaps() {
  const navigation = useRootNavigationState();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!pushSupported || !navigation?.key) return;
    function open(response: Notifications.NotificationResponse | null) {
      const data = notificationData(response);
      if (!response || !isServerNotification(data)) return;
      const id = response.notification.request.identifier;
      if (last.current === id) return;
      last.current = id;
      router.push(notificationPath(data) as never);
      void Notifications.clearLastNotificationResponseAsync();
    }
    const listener = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => listener.remove();
  }, [navigation?.key]);
  return null;
}
