import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji } from "~/components/emoji";
import { Text } from "~/components/text";
import { Avatar, Chip, EmptyState, PointsChip, Segmented, Title } from "~/components/ui";
import { formatNumber } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Period = "week" | "month" | "all";
type Tab = "communities" | "people";
type Entry = { key: string; name: string; sub: string; points: number; mine: boolean };

/** Podium order is 2 · 1 · 3. #1 sits higher, bigger, with a crown. */
const PODIUM = [
  { place: 2, size: 72, ring: colors.borderDark, medal: "medalSilver", lift: 28 },
  { place: 1, size: 96, ring: colors.gold, medal: "medalGold", lift: 0 },
  { place: 3, size: 72, ring: colors.orange, medal: "medalBronze", lift: 28 },
] as const;

/** Score circles cycle through the tile colours, like the reference. */
const SCORE_COLORS = [colors.lime, colors.orange, colors.purple, colors.cyan, colors.pink];
const SCORE_TEXT_DARK = new Set([colors.lime, colors.cyan]);

export default function Leaderboard() {
  const { t } = useI18n();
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
        contentContainerClassName="px-5 pb-36 pt-3 gap-2"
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

            {!query.isPending && rows.length === 0 ? <EmptyState emoji="trophy" message={t("leaderboard.empty")} /> : null}

            {top.length > 0 ? (
              <View className="flex-row items-start justify-between pt-6">
                {PODIUM.map(({ place, size, ring, medal, lift }) => {
                  const e = top[place - 1];
                  if (!e) return <View key={place} className="flex-1" />;
                  return (
                    <View key={e.key} className="flex-1 items-center" style={{ marginTop: lift }}>
                      {place === 1 ? (
                        <View className="-mb-3 z-10">
                          <Emoji name="crown" size={40} />
                        </View>
                      ) : null}
                      <View style={{ borderColor: ring, borderWidth: 4, borderRadius: 999, padding: 3 }}>
                        <Avatar name={e.name} seed={e.key} size={size} />
                      </View>
                      <View className="-mt-4">
                        <Emoji name={medal} size={34} />
                      </View>
                      <Text className={`mt-1 text-center text-[15px] font-bold ${e.mine ? "text-lime-deep" : "text-ink"}`} numberOfLines={1}>{e.name}</Text>
                      <Text className="text-[13px] font-semibold text-muted">{formatNumber(e.points)} pwen</Text>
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
        <View className="absolute bottom-[104px] left-0 right-0 px-5">
          <Line entry={rows[myIndex]!} rank={myIndex + 1} badge={badge(rows[myIndex]!, 44)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Line({ entry, rank, badge }: { entry: Entry; rank: number; badge: React.ReactNode }) {
  const score = SCORE_COLORS[(rank - 4) % SCORE_COLORS.length]!;
  return (
    <View className={`flex-row items-center gap-3 rounded-[24px] px-3 py-3 ${entry.mine ? "bg-lime-soft" : "bg-card"}`}>
      <View className="h-9 w-9 items-center justify-center rounded-full bg-background">
        <Text className="text-[14px] font-bold text-muted">{rank}</Text>
      </View>
      {badge}
      <View className="flex-1">
        <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>{entry.name}</Text>
        {entry.sub ? <Text className="text-[12px] text-muted" numberOfLines={1}>{entry.sub}</Text> : null}
      </View>
      <View style={{ backgroundColor: score }} className="h-12 min-w-12 items-center justify-center rounded-full px-3">
        <Text className={`font-display text-[16px] ${SCORE_TEXT_DARK.has(score) ? "text-ink" : "text-white"}`}>{formatNumber(entry.points)}</Text>
      </View>
    </View>
  );
}
