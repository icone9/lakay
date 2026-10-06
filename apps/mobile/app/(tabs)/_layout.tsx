import { Redirect, router, Tabs } from "expo-router";
import { Plus } from "lucide-react-native";
import { View } from "react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { FONT } from "~/components/text";
import { Loading, Press3D } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { usePendingReports } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/** A 3D icon; the active tab sits in a blue box, like a selected lesson. */
function TabIcon({ name, focused }: { name: EmojiName; focused: boolean }) {
  return (
    <View
      className={`h-10 w-14 items-center justify-center rounded-2xl border-2 ${focused ? "border-blue bg-blue-soft" : "border-transparent"}`}
      style={{ opacity: focused ? 1 : 0.55 }}
    >
      <Emoji name={name} size={28} />
    </View>
  );
}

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
        tabBarActiveTintColor: colors.blueDark,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 2,
          height: 86,
          paddingTop: 6,
        },
        tabBarIconStyle: { height: 42, marginBottom: 4 },
        tabBarLabelStyle: { fontSize: 11, fontFamily: FONT.bold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("tabs.home"), tabBarIcon: ({ focused }) => <TabIcon name="house" focused={focused} /> }}
      />
      <Tabs.Screen
        name="map"
        options={{ title: t("tabs.map"), tabBarIcon: ({ focused }) => <TabIcon name="worldMap" focused={focused} /> }}
      />
      <Tabs.Screen
        name="act"
        options={{
          title: t("tabs.action"),
          tabBarButton: () => (
            <View className="flex-1 items-center">
              <View className="-mt-5">
                <Press3D face={colors.primary} edge={colors.primaryShadow} radius={22} depth={5} onPress={() => router.push("/action")} accessibilityLabel={t("tabs.action")}>
                  <View className="h-16 w-16 items-center justify-center">
                    <Plus color="#fff" size={34} strokeWidth={3.25} />
                  </View>
                </Press3D>
              </View>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="impact"
        options={{ title: t("tabs.gallery"), tabBarIcon: ({ focused }) => <TabIcon name="framedPicture" focused={focused} /> }}
      />
      <Tabs.Screen
        name="leaderboard"
        options={{ title: t("tabs.leaderboard"), tabBarIcon: ({ focused }) => <TabIcon name="trophy" focused={focused} /> }}
      />
    </Tabs>
  );
}
