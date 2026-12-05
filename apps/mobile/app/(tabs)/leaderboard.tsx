import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji } from "~/components/emoji";
import { Text } from "~/components/text";
import { Avatar, Chip, EmptyState, PointsChip, Segmented, Title, Notice, Button } from "~/components/ui";
import { formatNumber } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Period = "week" | "month" | "all";
type Tab = "communities" | "people";
type Entry = { key: string; name: string; sub: string; points: number; mine: boolean };

/** Podium order is 2 · 1 · 3, with a crown for the leader. */
const PODIUM = [
  { place: 2, size: 72, ring: colors.borderDark, medal: "medalSilver" },
  { place: 1, size: 96, ring: colors.gold, medal: "medalGold" },
  { place: 3, size: 72, ring: colors.orange, medal: "medalBronze" },
] as const;

export default function Leaderboard() {
  const { t, errorText } = useI18n();
  const { width } = useWindowDimensions();
  const columnWidth = (Math.min(width, 680) - 40) / 3;
  const [tab, setTab] = useState<Tab>("communities");
  const [period, setPeriod] = useState<Period>("month");
  const me = trpc.me.get.useQuery();
  const communities = trpc.leaderboard.communities.useQuery({ period }, { enabled: tab === "communities" });
  const people = trpc.leaderboard.people.useQuery({ period }, { enabled: tab === "people" });
  const query = tab === "communities" ? communities : people;

  const rows: Entry[] =
    tab === "communities"
      ? (communities.data ?? []).map((r) => ({
          key: r.communityId,
          name: r.name,
          sub: `${t("leaderboard.contributors", { n: r.contributors })} · ${t("leaderboard.perMember", { n: r.perMember })}`,
          points: r.points,
          mine: r.communityId === me.data?.communityId,
        }))
      : (people.data ?? []).map((r) => ({
          key: r.userId,
          name: r.name || "—",
          sub: r.communityName ?? "",
          points: r.points,
          mine: r.userId === me.data?.id,
        }));

  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const myIndex = rows.findIndex((r) => r.mine);

  const badge = (e: Entry, size: number) => <Avatar name={e.name} seed={e.key} size={size} />;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <FlatList
        data={rest}
        keyExtractor={(r) => r.key}
        contentContainerClassName="px-5 pb-6 pt-3 gap-2"
        contentContainerStyle={{ width: "100%", maxWidth: 680, alignSelf: "center" }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={async () => { await query.refetch(); }} tintColor={colors.ink} />}
        ListHeaderComponent={
          <View className="mb-3 gap-5">
            <View className="flex-row items-center justify-between">
              <Title>{t("leaderboard.title")}</Title>
              <PointsChip points={me.data?.points ?? 0} onPress={() => router.push("/profile")} />
            </View>
            <Segmented
              options={[
                { value: "communities", label: t("leaderboard.communities") },
                { value: "people", label: t("leaderboard.people") },
              ]}
              value={tab}
              onChange={setTab}
            />
            <View className="flex-row gap-2">
              {(["week", "month", "all"] as const).map((p) => (
                <Chip key={p} label={t(`leaderboard.${p}`)} selected={period === p} onPress={() => setPeriod(p)} />
              ))}
            </View>

            {query.isPending ? <ActivityIndicator color={colors.ink} className="py-8" /> : null}
            {query.error ? <><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} variant="secondary" onPress={() => { void query.refetch(); }} /></> : null}
            {!query.isPending && !query.error && rows.length === 0 ? <EmptyState emoji="trophy" message={t("leaderboard.empty")} /> : null}

            {top.length > 0 ? (
              <View className="flex-row items-start pt-1">
                {PODIUM.map(({ place, size: baseSize, ring, medal }) => {
                  const e = top[place - 1];
                  if (!e) return <View key={place} className="flex-1" />;
                  const size = Math.min(baseSize, columnWidth - 20);
                  return (
                    <View key={e.key} className="min-w-0 flex-1 items-center px-1">
                      <View style={{ height: 146, paddingBottom: 12 }} className="w-full items-center justify-end">
                        {place === 1 ? <View style={{ position: "absolute", bottom: size + 22 }}><Emoji name="crown" size={32} /></View> : null}
                        <View style={{ borderColor: ring, borderWidth: 3, borderRadius: 999, padding: 3 }}>
                          <Avatar name={e.name} seed={e.key} size={size} />
                        </View>
                        <View className="absolute bottom-0"><Emoji name={medal} size={28} /></View>
                      </View>
                      <Text className={`mt-1 w-full text-center text-[14px] leading-[18px] font-bold ${e.mine ? "text-lime-deep" : "text-ink"}`} style={{ minHeight: 38 }} numberOfLines={2}>{e.name}</Text>
                      <Text className="text-center text-[13px] leading-5 text-muted">{formatNumber(e.points)} {t("common.points")}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => <Line entry={item} rank={index + 4} badge={badge(item, 44)} />}
      />
      {myIndex > 6 ? (
        <View className="w-full max-w-[680px] self-center border-t border-border bg-background px-5 py-2">
          <Line entry={rows[myIndex]!} rank={myIndex + 1} badge={badge(rows[myIndex]!, 44)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Line({ entry, rank, badge }: { entry: Entry; rank: number; badge: React.ReactNode }) {
  return (
    <View className={`flex-row items-center gap-2.5 rounded-[24px] px-3 py-3 ${entry.mine ? "bg-lime-soft" : "bg-card"}`}>
      <View className="h-8 w-8 items-center justify-center rounded-full bg-background">
        <Text className="text-[14px] font-bold text-muted">{rank}</Text>
      </View>
      {badge}
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] font-bold text-ink" numberOfLines={2}>{entry.name}</Text>
        {entry.sub ? <Text className="mt-0.5 text-[13px] leading-[18px] text-muted" numberOfLines={2}>{entry.sub}</Text> : null}
      </View>
      <View className={`min-h-[44px] min-w-[52px] items-center justify-center rounded-full px-3 ${entry.mine ? "bg-lime" : "bg-background"}`}>
        <Text className="font-display text-[16px] text-ink">{formatNumber(entry.points)}</Text>
      </View>
    </View>
  );
}
