import "../global.css";

import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque";
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PushSync } from "~/components/push-sync";
import { ReminderSync } from "~/components/reminders";
import { ApiProvider } from "~/lib/api-provider";
import { NotificationsInboxProvider } from "~/lib/notifications-inbox";
import { colors } from "~/lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_800ExtraBold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const ready = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  // Hold the splash for the fonts (local files, a few ms) rather than flash system type.
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
          <ApiProvider>
            <NotificationsInboxProvider>
              <ReminderSync />
              <PushSync />
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.background },
                }}
              >
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="sign-in" />
                <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
                <Stack.Screen name="action" options={{ presentation: "transparentModal", animation: "fade" }} />
                <Stack.Screen name="report/new" options={{ presentation: "modal" }} />
                <Stack.Screen name="cleanup/new" options={{ presentation: "modal" }} />
                <Stack.Screen name="sites/new" options={{ presentation: "modal" }} />
              </Stack>
            </NotificationsInboxProvider>
          </ApiProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
