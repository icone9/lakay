import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { ExpoConfig } from "expo/config";

/**
 * EXPO_PUBLIC_API_URL points the app at the API. Unset in development, the app uses
 * the Metro host's IP on port 3101 (see lib/config.ts), so a phone on the same Wi-Fi
 * reaches `pnpm dev:api` with no setup.
 */
const releaseMode = process.env.APP_RELEASE_MODE;
const release = releaseMode === "preview" || releaseMode === "production" || process.env.NODE_ENV === "production";
const publicApiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
if (release) {
  if (!publicApiUrl) throw new Error("Release builds require EXPO_PUBLIC_API_URL.");
  const url = new URL(publicApiUrl);
  if (url.protocol !== "https:" || url.origin !== publicApiUrl || url.username || url.password || /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname)) {
    throw new Error("Release EXPO_PUBLIC_API_URL must be a public HTTPS origin without a path, query, or credentials.");
  }
}

/**
 * Firebase (FCM) for push on Android. On EAS it is the secret file variable
 * GOOGLE_SERVICES_JSON (the file is excluded from the upload by .easignore); locally a
 * google-services.json beside this file, ignored by Git. Without it the app builds and
 * runs with the inbox but no push.
 */
const localGoogleServices = resolve(__dirname, "google-services.json");
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || (existsSync(localGoogleServices) ? localGoogleServices : undefined);

const config: ExpoConfig = {
  name: "Lakay",
  slug: "lakay",
  owner: "berlensky99",
  scheme: "lakay",
  version: "0.1.0",
  extra: { apiUrl: publicApiUrl, releaseMode: releaseMode ?? "development", eas: { projectId: "a45e03d4-2770-4fed-b7db-e65a90069860" } },
  orientation: "portrait",
  userInterfaceStyle: "light",
  // The web preview is a client app; the Hono API handles server requests.
  web: { output: "single" },
  ios: {
    bundleIdentifier: "app.lakay",
    supportsTablet: false,
  },
  android: {
    package: "app.lakay",
    versionCode: 1,
    softwareKeyboardLayoutMode: "resize",
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  plugins: [
    "expo-router",
    "expo-notifications",
    "expo-font",
    "expo-image",
    "expo-status-bar",
    "expo-web-browser",
    "expo-secure-store",
    "expo-sharing",
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Lakay bezwen kamera a pou foto anvan/apre netwayaj yo ak foto resi depans ak prèv peman yo.",
        photosPermission:
          "Lakay bezwen aksè ak foto ou chwazi yo pou atache resi depans ak prèv peman nan rejis ekip la.",
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Lakay sèvi ak pozisyon ou pou make kote fatra a ye epi konfime ou te la nan netwayaj la.",
      },
    ],
    [
      "expo-splash-screen",
      { backgroundColor: "#0B3D2E" },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
