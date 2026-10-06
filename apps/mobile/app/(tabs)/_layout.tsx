import { Redirect, router, Tabs } from "expo-router";
import { House, Images, Map, Plus, Trophy } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { FONT } from "~/components/text";
import { Loading } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { usePendingReports } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/** Signed-in, onboarded users only. Everyone else is sent where they need to go. */
export default function TabsLayout() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const me = trpc.me.get.useQuery(undefined, { enabled: signedIn });
  // Keeps queued offline reports flowing whenever the app is open.
  usePendingReports(signedIn);

  if (session.isPending) return <Loading />;
  if (!signedIn) return <Redirect href="/sign-in" />;
  if (me.isPending) return <Loading />;
  if (me.data?.needsOnboarding) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          height: 68,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 11, fontFamily: FONT.semibold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("tabs.home"), tabBarIcon: ({ color }) => <House color={color} size={24} /> }}
      />
      <Tabs.Screen
        name="map"
        options={{ title: t("tabs.map"), tabBarIcon: ({ color }) => <Map color={color} size={24} /> }}
      />
      <Tabs.Screen
        name="act"
        options={{
          title: t("tabs.action"),
          tabBarButton: () => (
            <View className="flex-1 items-center">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("tabs.action")}
                onPress={() => router.push("/action")}
                className="-mt-6 h-16 w-16 items-center justify-center rounded-full border-4 border-card bg-primary active:scale-95"
                style={{ shadowColor: colors.primaryDark, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}
              >
                <Plus color="#fff" size={30} strokeWidth={2.75} />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="impact"
        options={{ title: t("tabs.gallery"), tabBarIcon: ({ color }) => <Images color={color} size={24} /> }}
      />
      <Tabs.Screen
        name="leaderboard"
        options={{ title: t("tabs.leaderboard"), tabBarIcon: ({ color }) => <Trophy color={color} size={24} /> }}
      />
    </Tabs>
  );
}
