import { router, useRootNavigationState } from "expo-router";
import { Bell, BellOff } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { cleanupReturnPath, type ReminderCleanup } from "~/lib/reminder-plan";
import { Notifications, pruneRemindersForAccount, reminderPreferences, remindersSupported, setCleanupReminder, syncReminders } from "~/lib/reminders";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
import { Body, Button, Notice } from "./ui";

/** Keeps cancellations/leaves in sync whenever fresh server data arrives, including on app resume. */
export function ReminderSync() {
  const session = authClient.useSession();
  const navigation = useRootNavigationState();
  const lastResponse = useRef<string | null>(null);
  const accountId = session.data?.user.id;
  const upcoming = trpc.cleanups.mineUpcoming.useQuery({ accountId: accountId ?? "" }, {
    enabled: remindersSupported && Boolean(accountId),
    refetchOnWindowFocus: "always", refetchInterval: 60_000,
  });
  useEffect(() => {
    if (!session.isPending) void pruneRemindersForAccount(accountId ?? null).catch(() => undefined);
  }, [accountId, session.isPending]);

  useEffect(() => {
    if (session.isPending || !remindersSupported) return;
    if (!accountId) { void syncReminders(null, []).catch(() => undefined); return; }
    // A network error must not wipe valid offline reminders.
    if (upcoming.isSuccess) void syncReminders(accountId, upcoming.data).catch((e) => console.warn("Reminder sync failed", e));
  }, [accountId, session.isPending, upcoming.data, upcoming.dataUpdatedAt, upcoming.isSuccess]);

  useEffect(() => {
    if (!remindersSupported || !navigation?.key) return;
    function open(response: Notifications.NotificationResponse | null) {
      const data = response?.notification.request.content.data;
      if (data?.kind !== "cleanup-reminder" || !response) return;
      const responseId = response.notification.request.identifier;
      if (lastResponse.current === responseId) return;
      lastResponse.current = responseId;
      const path = cleanupReturnPath(`/cleanup/${String(data.cleanupId)}`);
      if (path) { router.push(path); void Notifications.clearLastNotificationResponseAsync(); }
    }
    const listener = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => listener.remove();
  }, [navigation?.key]);
  return null;
}

export function CleanupReminderControl({ cleanup }: { cleanup: ReminderCleanup }) {
  const { t } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id;
  const utils = trpc.useUtils();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    let live = true;
    setEnabled(false);
    if (accountId) void reminderPreferences(accountId).then((ids) => { if (live) setEnabled(ids.includes(cleanup.id)); }).catch(() => undefined);
    return () => { live = false; };
  }, [accountId, cleanup.id]);
  if (!remindersSupported || !accountId || cleanup.status !== "planned" || new Date(cleanup.startsAt).getTime() <= Date.now()) return null;

  async function toggle() {
    if (!accountId) return;
    setBusy(true); setError(null); setDenied(false);
    try {
      const events = enabled ? [] : await utils.cleanups.mineUpcoming.fetch({ accountId });
      if (!enabled && !events.some((event) => event.id === cleanup.id)) throw new Error("cleanup_closed");
      const result = await setCleanupReminder(accountId, cleanup.id, !enabled, events);
      if (result === "denied") setDenied(true);
      else if (result === "too-late") setError(t("reminders.tooLate"));
      else if (result === "saved") setEnabled(!enabled);
    } catch { setError(t("reminders.failed")); }
    finally { setBusy(false); }
  }
  if (!enabled && new Date(cleanup.startsAt).getTime() - Date.now() <= 3_600_000) return <Body muted>{t("reminders.tooLate")}</Body>;
  return <View className="gap-2">
    <Button label={enabled ? t("reminders.disable") : t("reminders.enable")} variant="secondary"
      icon={enabled ? <BellOff color={colors.ink} size={18} /> : <Bell color={colors.ink} size={18} />} loading={busy} onPress={toggle} />
    <Body muted>{enabled ? t("reminders.enabled") : t("reminders.explain")}</Body>
    {error ? <Notice tone="red">{error}</Notice> : null}
    {denied ? <><Notice tone="amber">{t("reminders.denied")}</Notice><Button variant="ghost" label={t("reminders.settings")} onPress={() => { void Linking.openSettings(); }} /></> : null}
  </View>;
}
