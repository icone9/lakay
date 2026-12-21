import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { PushRecord } from "./push-plan";

/**
 * Push from the Lakay API, through Beeper and Firebase Cloud Messaging.
 *
 * Android only for now: `getDevicePushTokenAsync` returns an FCM token there, which is
 * what Beeper delivers to. On iOS it returns a raw APNs token, which Beeper refuses;
 * iOS needs Firebase Messaging first (see docs/BEEPER_NOTIFICATIONS_PLAN.md).
 *
 * A build without `google-services.json` has no FCM: the token call fails, and the app
 * carries on without push (the inbox still works).
 */
export const pushSupported = Platform.OS === "android";

/** The Android channel server notifications are sent to (`androidChannel` in the API). */
export const PUSH_CHANNEL = "cleanups";

const RECORD_KEY = "lakay.push.registered";
const PENDING_RELEASE_KEY = "lakay.push.pendingRelease";

export async function ensurePushChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL, {
    name: "Netwayaj",
    description: "Konfimasyon, verifikasyon ak nouvèl netwayaj ou yo",
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** This phone's FCM token, or null without permission, Firebase, or support. Never asks. */
export async function currentPushToken(): Promise<string | null> {
  if (!pushSupported) return null;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return null;
    await ensurePushChannel();
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === "string" && token.data.length >= 10 ? token.data : null;
  } catch {
    return null;
  }
}

export type PushPermission = "granted" | "denied" | "undetermined" | "unsupported";

export async function pushPermission(): Promise<PushPermission> {
  if (!pushSupported) return "unsupported";
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return "granted";
  return permission.canAskAgain ? "undetermined" : "denied";
}

const permissionListeners = new Set<() => void>();

/** Called when this app was just granted permission, so registration need not wait. */
export function onPushPermissionGranted(listener: () => void): () => void {
  permissionListeners.add(listener);
  return () => { permissionListeners.delete(listener); };
}

/** Asks for permission (Android 13+ shows the system prompt). Only call from a user action. */
export async function requestPushPermission(): Promise<PushPermission> {
  if (!pushSupported) return "unsupported";
  await ensurePushChannel();
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
  if (permission.granted) { permissionListeners.forEach((listener) => listener()); return "granted"; }
  return permission.canAskAgain ? "undetermined" : "denied";
}

/** The registration the server confirmed, so an unchanged phone does not register again. */
export async function readPushRecord(): Promise<PushRecord | null> {
  try {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(RECORD_KEY)) ?? "null");
    const r = value as PushRecord | null;
    return r && typeof r.userId === "string" && typeof r.token === "string" ? r : null;
  } catch {
    return null;
  }
}

export async function writePushRecord(record: PushRecord | null) {
  if (record) await AsyncStorage.setItem(RECORD_KEY, JSON.stringify(record));
  else await AsyncStorage.removeItem(RECORD_KEY);
}

/** A release that failed offline, retried at the next start. */
export async function readPendingRelease(): Promise<string | null> {
  return AsyncStorage.getItem(PENDING_RELEASE_KEY);
}

export async function writePendingRelease(token: string | null) {
  if (token) await AsyncStorage.setItem(PENDING_RELEASE_KEY, token);
  else await AsyncStorage.removeItem(PENDING_RELEASE_KEY);
}

/** The data of a tapped notification, wherever this platform put it. */
export function notificationData(response: Notifications.NotificationResponse | null): Record<string, unknown> | null {
  if (!response) return null;
  const { content, trigger } = response.notification.request;
  if (content.data && Object.keys(content.data).length > 0) return content.data as Record<string, unknown>;
  // An FCM message the system drew: its data is on the remote message.
  const remote = (trigger as { remoteMessage?: { data?: Record<string, unknown> } } | null)?.remoteMessage;
  return remote?.data ?? null;
}

export { Notifications };
