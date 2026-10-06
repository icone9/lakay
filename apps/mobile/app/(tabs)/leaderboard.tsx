import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji } from "~/components/emoji";
import { Text } from "~/components/text";
import { Avatar, Chip, EmptyState, Segmented, Title } from "~/components/ui";
import { formatNumber } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Period = "week" | "month" | "all";
type Tab = "communities" | "people";
type Entry = { key: string; name: string; sub: string; points: number; mine: boolean };

/** Podium order is 2 · 1 · 3, with heights and colours that say who's first at a glance. */
const PODIUM = [
  { place: 2, height: 70, base: "bg-border border-border-dark", medal: "medalSilver" },
  { place: 1, height: 100, base: "bg-gold border-gold-shadow", medal: "medalGold" },
  { place: 3, height: 54, base: "bg-orange border-orange-shadow", medal: "medalBronze" },
] as const;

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
        contentContainerClassName="px-5 pb-10 pt-3 gap-2"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => query.refetch()} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="mb-3 gap-4">
            <Title>{t("leaderboard.title")}</Title>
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
              <View className="flex-row items-end gap-2 pt-4">
                {PODIUM.map(({ place, height, base, medal }) => {
                  const e = top[place - 1];
                  if (!e) return <View key={place} className="flex-1" />;
                  return (
                    <View key={e.key} className="flex-1 items-center gap-2">
                      {badge(e, place === 1 ? 60 : 48)}
                      <Text className={`text-center text-[14px] font-bold ${e.mine ? "text-primary" : "text-ink"}`} numberOfLines={1}>{e.name}</Text>
                      <Text className="text-[13px] font-semibold text-muted">{formatNumber(e.points)}</Text>
                      <View style={{ height }} className={`w-full items-center justify-start rounded-t-3xl border-b-0 border-t-4 pt-2 ${base}`}>
                        <Emoji name={medal} size={place === 1 ? 46 : 38} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <Line entry={item} rank={index + 4} badge={badge(item, 40)} />
        )}
      />
      {myIndex > 6 ? (
        <View className="border-t border-border bg-card px-5 py-2">
          <Line entry={rows[myIndex]!} rank={myIndex + 1} badge={badge(rows[myIndex]!, 40)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Line({ entry, rank, badge }: { entry: Entry; rank: number; badge: React.ReactNode }) {
  return (
    <View className={`flex-row items-center gap-3 rounded-2xl border-2 px-3 py-2.5 ${entry.mine ? "border-primary bg-primary-soft" : "border-border bg-card"}`}>
      <Text className="w-7 text-center text-[16px] font-black text-muted">{rank}</Text>
      {badge}
      <View className="flex-1">
        <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>{entry.name}</Text>
        {entry.sub ? <Text className="text-[12px] text-muted" numberOfLines={1}>{entry.sub}</Text> : null}
      </View>
      <Text className="text-[17px] font-black text-ink">{formatNumber(entry.points)}</Text>
    </View>
  );
}
