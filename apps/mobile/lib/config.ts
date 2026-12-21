import { apiUrlForRuntime } from "./api-url";
import Constants from "expo-constants";

/**
 * EXPO_PUBLIC_API_URL wins. Otherwise, in development, the API is assumed to run on
 * the same machine as Metro: take Metro's host (the LAN IP the phone already reaches)
 * and swap in port 3101.
 */
export function getApiUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL ?? Constants.expoConfig?.extra?.apiUrl;
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return apiUrlForRuntime(typeof explicit === "string" ? explicit : undefined, host, __DEV__);
}

/** Photo URLs come back relative when the API has no CDN configured. */
export function resolveMediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  return url.startsWith("/") ? `${getApiUrl()}${url}` : url;
}
