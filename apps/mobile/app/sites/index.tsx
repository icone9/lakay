import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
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
  const { t } = useI18n();
  const session = authClient.useSession();
  const [here, setHere] = useState<Coords | null>(null);
  const [locError, setLocError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    lastKnownPosition().then((p) => p && setHere((cur) => cur ?? p)).catch(() => undefined);
    currentPosition()
      .then(setHere)
      .catch(() => setLocError(true));
  }, []);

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
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={async () => { await query.refetch(); }} tintColor={colors.ink} />}
      footer={session.data ? <Button label={t("sites.add")} variant="lime" onPress={() => router.push("/sites/new")} /> : null}
    >
      <Header />
      <View className="gap-3">
        <Headline lead={t("sites.lead")} accent={t("sites.accent")} color={colors.purple} />
        <Text className="text-[15px] leading-[22px] text-muted">{t("sites.subtitle")}</Text>
      </View>

      {/* How it works: the whole lifecycle, in three cards. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2.5 pr-5" className="-mr-5">
        <HowCard n={1} bg={colors.pink} emoji="roundPushpin" text={t("sites.how1")} />
        <HowCard n={2} bg={colors.lime} emoji="peopleHugging" text={t("sites.how2")} />
        <HowCard n={3} bg={colors.cyan} emoji="checkMarkButton" text={t("sites.how3")} />
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5" className="-mr-5">
        {filters.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

      {filter !== "mine" && !here ? (
        locError ? (
          <Notice tone="amber">{t("sites.needLocation")}</Notice>
        ) : (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator color={colors.muted} size="small" />
            <Text className="text-muted">{t("sites.locating")}</Text>
          </View>
        )
      ) : query.isPending ? (
        <ActivityIndicator color={colors.ink} className="py-6" />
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
    <View style={{ backgroundColor: bg }} className="w-56 gap-3 rounded-[24px] p-4">
      <View className="flex-row items-center justify-between">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-ink">
          <Text className="text-[14px] font-bold text-white">{n}</Text>
        </View>
        <Emoji name={emoji} size={36} />
      </View>
      <Text className="text-[14px] font-semibold leading-5 text-ink">{text}</Text>
    </View>
  );
}
