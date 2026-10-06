import type { ExpoConfig } from "expo/config";

/**
 * EXPO_PUBLIC_API_URL points the app at the API. Unset in development, the app uses
 * the Metro host's IP on port 3001 (see lib/config.ts), so a phone on the same Wi-Fi
 * reaches `pnpm dev:api` with no setup.
 */
const config: ExpoConfig = {
  name: "Lakay",
  slug: "lakay",
  scheme: "lakay",
  version: "0.0.1",
  orientation: "portrait",
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: "app.lakay",
    supportsTablet: false,
    config: { googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY },
  },
  android: {
    package: "app.lakay",
    config: { googleMaps: { apiKey: process.env.GOOGLE_MAPS_API_KEY } },
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sharing",
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Lakay bezwen kamera a pou pran foto fatra a ak foto anvan/apre netwayaj yo.",
        photosPermission: false,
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
