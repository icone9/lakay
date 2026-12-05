import * as Haptics from "expo-haptics";
import { Redirect, router, Tabs } from "expo-router";
import { House, Images, type LucideIcon, Map, Plus, Trophy } from "lucide-react-native";
import type { ComponentProps } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "~/components/text";
import { ConnectionError, Loading } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { usePendingReports } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { useKeyboardVisible } from "~/lib/use-keyboard-visible";
import { trpc } from "~/lib/trpc";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, LucideIcon> = {
  index: House,
  map: Map,
  impact: Images,
  leaderboard: Trophy,
};

/**
 * Floating dark pill: the active tab grows into a lime pill with its name, the rest
 * are icons. The "+" sits beside it as its own lime circle — the one action that
 * matters most is never inside a menu.
 */
function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboardVisible = useKeyboardVisible();
  const { t } = useI18n();
  const compact = width < 360;
  if (keyboardVisible) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{ paddingBottom: Math.max(insets.bottom, 10), paddingTop: 8, paddingHorizontal: compact ? 12 : 16, backgroundColor: colors.background, flexShrink: 0 }}
    >
      <View className="w-full max-w-[680px] self-center flex-row items-center gap-2.5">
        <View className="h-[64px] flex-1 flex-row items-center rounded-full bg-ink px-1.5" style={shadow}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const Icon = ICONS[route.name] ?? House;
            const label = descriptors[route.key]?.options.title ?? route.name;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
                onPress={() => {
                  const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) {
                    void Haptics.selectionAsync();
                    navigateToTab(route.key);
                  }
                }}
                className={`h-[48px] flex-row items-center justify-center gap-1 rounded-full ${focused ? "min-w-0 flex-1 bg-lime px-2" : "w-[44px]"}`}
              >
                <Icon color={focused ? colors.ink : "#FFFFFFB3"} size={22} strokeWidth={2.25} />
                {focused ? <Text className="shrink text-[13px] font-bold text-ink" numberOfLines={1}>{label}</Text> : null}
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("tabs.action")}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push("/action");
          }}
          className="h-[60px] w-[60px] items-center justify-center rounded-full bg-lime active:scale-95"
          style={[shadow, compact ? { width: 56, height: 56 } : undefined]}
        >
          <Plus color={colors.ink} size={28} strokeWidth={2.5} />
        </Pressable>
      </View>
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

  // Can't reach the API: say so, instead of spinning forever or signing the user out.
  const unreachable = (!session.data && session.error) || (signedIn && me.isError && !me.data);
  if (unreachable) {
    return (
      <ConnectionError
        title={t("connection.title")}
        body={t("connection.body")}
        retryLabel={t("connection.retry")}
        retrying={session.isRefetching || me.isFetching}
        onRetry={() => {
          void session.refetch();
          if (signedIn) void me.refetch();
        }}
      />
    );
  }
  if (session.isPending) return <Loading />;
  if (!signedIn) return <Redirect href="/sign-in" />;
  if (me.isPending) return <Loading />;
  if (me.data?.needsOnboarding) return <Redirect href="/onboarding" />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: t("tabs.home") }} />
      <Tabs.Screen name="map" options={{ title: t("tabs.map") }} />
      <Tabs.Screen name="impact" options={{ title: t("tabs.gallery") }} />
      <Tabs.Screen name="leaderboard" options={{ title: t("tabs.leaderboard") }} />
    </Tabs>
  );
}

const shadow = {
  shadowColor: "#121412",
  shadowOpacity: 0.08,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
};
