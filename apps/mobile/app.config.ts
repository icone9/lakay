import type { ExpoConfig } from "expo/config";

/**
 * EXPO_PUBLIC_API_URL points the app at the API. Unset in development, the app uses
 * the Metro host's IP on port 3101 (see lib/config.ts), so a phone on the same Wi-Fi
 * reaches `pnpm dev:api` with no setup.
 */
const config: ExpoConfig = {
  name: "Lakay",
  slug: "lakay",
  scheme: "lakay",
  version: "0.0.1",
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
    softwareKeyboardLayoutMode: "resize",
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
