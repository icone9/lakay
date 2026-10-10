import { expoClient } from "@better-auth/expo/client";
import { phoneNumberClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { getApiUrl } from "./config";
import { fetchWithTimeout } from "./fetch-timeout";

/**
 * Phone-number sign-in. The session cookie lives in SecureStore; `authClient.getCookie()`
 * forwards it to tRPC and to photo uploads.
 */
export const authClient = createAuthClient({
  baseURL: getApiUrl(),
  fetchOptions: { customFetchImpl: (input, init) => fetchWithTimeout(input, init) },
  plugins: [
    expoClient({ scheme: "lakay", storagePrefix: "lakay", storage: SecureStore }),
    phoneNumberClient(),
  ],
});

/**
 * The session cookie to forward on API calls. Native apps keep it in SecureStore and
 * must send it by hand; a browser (the web preview) sends its own cookie and has no
 * SecureStore to read from.
 */
export async function sessionCookieHeader(): Promise<Record<string, string>> {
  if (Platform.OS === "web") return {};
  const cookie = await authClient.getCookie();
  return cookie ? { Cookie: cookie } : {};
}

/** "37 00 00 00", "509 3700-0000", "+50937000000" → "+50937000000", or null. */
export function normalizeHaitiPhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("509")) digits = digits.slice(3);
  return digits.length === 8 ? `+509${digits}` : null;
}
