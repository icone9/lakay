import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { REMINDER_PREFIX, reminderPlan, type ReminderCleanup } from "./reminder-plan";

export const remindersSupported = Platform.OS !== "web";
export type ReminderResult = "saved" | "denied" | "unsupported" | "too-late";
const CHANNEL = "cleanup-reminders";
const storageKey = (id: string) => `lakay.cleanupReminders.${id}`;
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.catch(() => undefined).then(work);
  queue = next;
  return next;
}

if (remindersSupported) Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function reminderPreferences(accountId: string): Promise<string[]> {
  const raw = await AsyncStorage.getItem(storageKey(accountId));
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

async function reconcile(accountId: string | null, events: ReminderCleanup[], enabled: string[]) {
  if (!remindersSupported) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const permission = accountId ? await Notifications.getPermissionsAsync() : null;
  const desired = permission?.granted && accountId ? reminderPlan(accountId, events, enabled) : [];
  const wanted = new Set(desired.map((item) => item.identifier));
  for (const item of scheduled) {
    if (item.identifier.startsWith(REMINDER_PREFIX) && !wanted.has(item.identifier)) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  }
  const existing = new Set(scheduled.map((item) => item.identifier));
  const added: string[] = [];
  try {
    for (const item of desired) {
      if (existing.has(item.identifier)) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: item.identifier,
        content: {
          title: item.hours === 24 ? "Netwayaj la se demen!" : "Netwayaj la kòmanse nan yon èdtan!",
          body: `${item.title} · Louvri Lakay pou verifye detay yo anvan ou pati.`,
          sound: "default",
          data: { kind: "cleanup-reminder", cleanupId: item.cleanupId, accountId },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(item.at), channelId: CHANNEL },
      });
      added.push(item.identifier);
    }
  } catch (error) {
    // A partly scheduled pair must not survive a failed opt-in.
    await Promise.allSettled(added.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
    throw error;
  }
}

/** Switching accounts must remove the previous person's alerts even while offline. */
export function pruneRemindersForAccount(accountId: string | null): Promise<void> {
  return serial(async () => {
    if (!remindersSupported) return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.identifier.startsWith(REMINDER_PREFIX) && item.content?.data?.accountId !== accountId) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  });
}

export function syncReminders(accountId: string | null, events: ReminderCleanup[]): Promise<void> {
  return serial(async () => reconcile(accountId, events, accountId ? await reminderPreferences(accountId) : []));
}

/** Permission is requested only after the person taps “Raple m”. */
export function setCleanupReminder(accountId: string, cleanupId: string, enabled: boolean, events: ReminderCleanup[]): Promise<ReminderResult> {
  return serial(async () => {
    if (!remindersSupported) return "unsupported";
    if (!enabled) {
      // A local opt-out must work offline and must not disturb other cleanups.
      const previous = await reminderPreferences(accountId);
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of scheduled) {
        if (item.identifier.startsWith(REMINDER_PREFIX) && item.content?.data?.accountId === accountId && item.content.data.cleanupId === cleanupId) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier);
        }
      }
      await AsyncStorage.setItem(storageKey(accountId), JSON.stringify(previous.filter((id) => id !== cleanupId)));
      return "saved";
    }
    if (!reminderPlan(accountId, events, [cleanupId]).length) return "too-late";
    if (enabled) {
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "Rapèl netwayaj", importance: Notifications.AndroidImportance.DEFAULT,
      });
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) return "denied";
    }
    const previous = await reminderPreferences(accountId);
    const next = enabled ? [...new Set([...previous, cleanupId])] : previous.filter((id) => id !== cleanupId);
    // Reconcile first: failed scheduling/cancellation must not appear saved in the UI.
    try {
      await reconcile(accountId, events, next);
      await AsyncStorage.setItem(storageKey(accountId), JSON.stringify(next));
    } catch (error) {
      await reconcile(accountId, events, previous).catch(() => undefined);
      throw error;
    }
    return "saved";
  });
}

export { Notifications };
