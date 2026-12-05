import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { SiteLine } from "~/components/sites";
import { Text } from "~/components/text";
import { Button, Chip, EmptyState, Header, Headline, Notice, Screen } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition, lastKnownPosition } from "~/lib/location";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Filter = "all" | "active" | "proposed" | "mine";

/** Where trash can go around here: find a site, propose one, look after one. */
export default function Sites() {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const [here, setHere] = useState<Coords | null>(null);
  const [locError, setLocError] = useState(false);
  const [locBusy, setLocBusy] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const locate = useCallback(async () => {
    setLocBusy(true);
    setLocError(false);
    setSettingsError(null);
    try {
      setHere(await currentPosition());
    } catch {
      setLocError(true);
    } finally {
      setLocBusy(false);
    }
  }, []);

  useEffect(() => {
    lastKnownPosition().then((p) => p && setHere((cur) => cur ?? p)).catch(() => undefined);
    void locate();
  }, [locate]);

  const nearby = trpc.sites.nearby.useQuery(
    { ...here!, stage: filter === "active" || filter === "proposed" ? filter : undefined },
    { enabled: Boolean(here) && filter !== "mine", placeholderData: (prev) => prev },
  );
  const mine = trpc.sites.mine.useQuery(undefined, { enabled: filter === "mine" && Boolean(session.data) });
  const query = filter === "mine" ? mine : nearby;
  const rows = query.data ?? [];

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("sites.all") },
    { key: "active", label: t("sites.active") },
    { key: "proposed", label: t("sites.proposed") },
    ...(session.data ? [{ key: "mine" as const, label: t("sites.mine") }] : []),
  ];

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={query.isRefetching || (locBusy && !here && filter !== "mine")} onRefresh={async () => { if (filter !== "mine" && !here) await locate(); else await query.refetch(); }} tintColor={colors.ink} />}
      footer={session.data ? <Button label={t("sites.add")} variant="lime" onPress={() => router.push("/sites/new")} /> : null}
    >
      <Header />
      <View className="gap-3">
        <Headline lead={t("sites.lead")} accent={t("sites.accent")} color={colors.purple} />
        <Text className="text-[15px] leading-[22px] text-muted">{t("sites.subtitle")}</Text>
      </View>

      {/* Keep every step visible without a hidden horizontal carousel. */}
      <View className="gap-2">
        <HowCard n={1} bg={colors.pink} emoji="roundPushpin" text={t("sites.how1")} />
        <HowCard n={2} bg={colors.lime} emoji="peopleHugging" text={t("sites.how2")} />
        <HowCard n={3} bg={colors.cyan} emoji="checkMarkButton" text={t("sites.how3")} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5" className="-mr-5">
        {filters.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

      {filter !== "mine" && !here ? (
        locError ? (
          <View className="gap-3">
            <Notice tone="amber">{t("sites.needLocation")}</Notice>
            <Button label={t("sites.tryLocation")} variant="secondary" loading={locBusy} onPress={() => { void locate(); }} />
            {Platform.OS !== "web" ? <Button small variant="ghost" label={t("sites.openSettings")} onPress={() => { void Linking.openSettings().catch((error: unknown) => setSettingsError(errorText(error))); }} /> : null}
            {settingsError ? <Notice tone="red">{settingsError}</Notice> : null}
          </View>
        ) : (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator color={colors.muted} size="small" />
            <Text className="text-muted">{t("sites.locating")}</Text>
          </View>
        )
      ) : query.isPending ? (
        <ActivityIndicator color={colors.ink} className="py-6" />
      ) : query.error ? (
        <View className="gap-3">
          <Notice tone="red">{errorText(query.error)}</Notice>
          <Button label={t("common.retry")} variant="secondary" onPress={() => { void query.refetch(); }} />
        </View>
      ) : rows.length === 0 ? (
        <EmptyState
          emoji="wastebasket"
          message={filter === "mine" ? t("sites.emptyMine") : t("sites.empty")}
        />
      ) : (
        <View className="gap-2">
          {rows.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => router.push(`/sites/${s.id}`)}
              className="rounded-[24px] bg-card p-3 active:opacity-80"
            >
              <SiteLine site={s} />
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

function HowCard({ n, bg, emoji, text }: { n: number; bg: string; emoji: EmojiName; text: string }) {
  return (
    <View style={{ backgroundColor: bg }} className="flex-row items-center gap-3 rounded-[20px] p-3">
      <View className="h-8 w-8 items-center justify-center rounded-full bg-ink">
        <Text className="text-[14px] font-bold text-white">{n}</Text>
      </View>
      <Text className="flex-1 text-[14px] font-semibold leading-5 text-ink">{text}</Text>
      <Emoji name={emoji} size={30} />
    </View>
  );
}
