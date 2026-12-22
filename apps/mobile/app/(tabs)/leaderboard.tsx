import { rankColors, rankLegend, WAITING_COLOR } from "@lakay/db/area-colors";
import { communeBySlug } from "@lakay/db/places";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji } from "~/components/emoji";
import { HaitiMap } from "~/components/haiti-map";
import { Text } from "~/components/text";
import { Avatar, Chip, EmptyState, PointsChip, Segmented, Title, Notice, Button } from "~/components/ui";
import { formatNumber } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Period = "week" | "month" | "all";
type Tab = "communities" | "people";
type Method = "points" | "vote" | "progress";
type Entry = { key: string; name: string; sub: string; value: string; unit: string; mine: boolean; href?: `/communities/${string}` };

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
  const [method, setMethod] = useState<Method>("points");
  const [view, setView] = useState<"list" | "map">("list");
  const [picked, setPicked] = useState<string | null>(null);
  const me = trpc.me.get.useQuery();
  const communities = trpc.communities.ranking.useQuery({ method, period }, { enabled: tab === "communities" });
  const people = trpc.leaderboard.people.useQuery({ period }, { enabled: tab === "people" });
  const query = tab === "communities" ? communities : people;

  const rows: Entry[] =
    tab === "communities"
      ? (communities.data?.items ?? []).map((r) => ({
          key: r.communityId,
          name: r.name,
          sub: `${r.department} · ${t(`leaderboard.count.${method}`, { n: r.count })}`,
          value: method === "vote" ? r.value.toFixed(1) : formatNumber(r.value),
          unit: t(`leaderboard.unit.${method}`),
          mine: r.communityId === me.data?.communityId,
          href: `/communities/${r.communityId}` as const,
        }))
      : (people.data ?? []).map((r) => ({
          key: r.userId,
          name: r.name || "—",
          sub: r.communityName ?? "",
          value: formatNumber(r.points),
          unit: t("common.points"),
          mine: r.userId === me.data?.id,
        }));
  const notEnough = tab === "communities" ? communities.data?.notEnough ?? 0 : 0;
  const onMap = tab === "communities" && view === "map";
  // Activity sits in a few places at first: open the map where the leader is.
  const leaderDepartment = communeBySlug(communities.data?.items[0]?.communityId)?.department ?? null;
  const colorsById = useMemo(
    () => rankColors(method, communities.data?.items ?? [], communities.data?.waiting ?? []),
    [method, communities.data],
  );

  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const myIndex = rows.findIndex((r) => r.mine);

  const badge = (e: Entry, size: number) => <Avatar name={e.name} seed={e.key} size={size} />;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <FlatList
        data={onMap ? [] : rest}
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
            {tab === "communities" ? (
              <View className="gap-2">
                <Segmented
                  options={[
                    { value: "list", label: t("leaderboard.view.list") },
                    { value: "map", label: t("leaderboard.view.map") },
                  ]}
                  value={view}
                  onChange={setView}
                />
                <View className="flex-row flex-wrap gap-2">
                  {(["points", "vote", "progress"] as const).map((m) => (
                    <Chip key={m} label={t(`leaderboard.method.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
                  ))}
                </View>
                <Text className="text-[13px] leading-[18px] text-muted">{t(`leaderboard.explain.${method}`)}</Text>
              </View>
            ) : null}
            <View className="flex-row gap-2">
              {(["week", "month", "all"] as const).map((p) => (
                <Chip key={p} label={t(`leaderboard.${p}`)} selected={period === p} onPress={() => setPeriod(p)} />
              ))}
            </View>
            {tab === "communities" && method === "vote" ? <Button small variant="secondary" label={t("leaderboard.voteCta")} onPress={() => me.data?.communityId ? router.push(`/communities/${me.data.communityId}`) : router.push("/profile")} /> : null}

            {query.isPending ? <ActivityIndicator color={colors.ink} className="py-8" /> : null}
            {query.error ? <><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} variant="secondary" onPress={() => { void query.refetch(); }} /></> : null}
            {onMap && !query.error ? (
              <View className="gap-3">
                <HaitiMap colorOf={(slug) => colorsById.get(slug)} selected={picked} onSelect={setPicked} startIn={leaderDepartment} />
                <Legend method={method} />
                {picked ? (
                  <Picked slug={picked} rank={rows.findIndex((r) => r.key === picked)} rows={rows} waiting={communities.data?.waiting ?? []} />
                ) : (
                  <Text className="text-[13px] leading-[18px] text-muted">{t("leaderboard.mapHint")}</Text>
                )}
              </View>
            ) : null}
            {!onMap && !query.isPending && !query.error && rows.length === 0 ? <EmptyState emoji="trophy" message={t(tab === "communities" ? `leaderboard.emptyMethod.${method}` : "leaderboard.empty")} /> : null}

            {!onMap && top.length > 0 ? (
              <View className="flex-row items-start pt-1">
                {PODIUM.map(({ place, size: baseSize, ring, medal }) => {
                  const e = top[place - 1];
                  if (!e) return <View key={place} className="flex-1" />;
                  const size = Math.min(baseSize, columnWidth - 20);
                  return (
                    <Pressable key={e.key} disabled={!e.href} onPress={() => e.href && router.push(e.href)} accessibilityRole={e.href ? "button" : undefined} className="min-w-0 flex-1 items-center px-1 active:opacity-80">
                      <View style={{ height: 146, paddingBottom: 12 }} className="w-full items-center justify-end">
                        {place === 1 ? <View style={{ position: "absolute", bottom: size + 22 }}><Emoji name="crown" size={32} /></View> : null}
                        <View style={{ borderColor: ring, borderWidth: 3, borderRadius: 999, padding: 3 }}>
                          <Avatar name={e.name} seed={e.key} size={size} />
                        </View>
                        <View className="absolute bottom-0"><Emoji name={medal} size={28} /></View>
                      </View>
                      <Text className={`mt-1 w-full text-center text-[14px] leading-[18px] font-bold ${e.mine ? "text-lime-deep" : "text-ink"}`} style={{ minHeight: 38 }} numberOfLines={2}>{e.name}</Text>
                      <Text className="text-center text-[13px] leading-5 text-muted">{e.value} {e.unit}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => <Line entry={item} rank={index + 4} badge={badge(item, 44)} />}
        ListFooterComponent={!onMap && notEnough > 0 ? <Text className="pt-2 text-center text-[13px] leading-[18px] text-muted">{t("leaderboard.notEnough", { n: notEnough })}</Text> : undefined}
      />
      {!onMap && myIndex > 6 ? (
        <View className="w-full max-w-[680px] self-center border-t border-border bg-background px-5 py-2">
          <Line entry={rows[myIndex]!} rank={myIndex + 1} badge={badge(rows[myIndex]!, 44)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Line({ entry, rank, badge }: { entry: Entry; rank: number; badge: React.ReactNode }) {
  return (
    <Pressable disabled={!entry.href} onPress={() => entry.href && router.push(entry.href)} accessibilityRole={entry.href ? "button" : undefined} className={`flex-row items-center gap-2.5 rounded-[24px] px-3 py-3 active:opacity-80 ${entry.mine ? "bg-lime-soft" : "bg-card"}`}>
      <View className="h-8 w-8 items-center justify-center rounded-full bg-background">
        <Text className="text-[14px] font-bold text-muted">{rank}</Text>
      </View>
      {badge}
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] font-bold text-ink" numberOfLines={2}>{entry.name}</Text>
        {entry.sub ? <Text className="mt-0.5 text-[13px] leading-[18px] text-muted" numberOfLines={2}>{entry.sub}</Text> : null}
      </View>
      <View className={`min-h-[44px] min-w-[52px] items-center justify-center rounded-full px-3 ${entry.mine ? "bg-lime" : "bg-background"}`}>
        <Text className="font-display text-[16px] text-ink">{entry.value}</Text>
      </View>
    </Pressable>
  );
}

/** Five colours and what their ends mean, then grey and white. */
function Legend({ method }: { method: Method }) {
  const { t } = useI18n();
  const { colors: scale, low, high } = rankLegend(method);
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Text className="text-[12px] text-muted">{low}</Text>
        <View className="h-3 flex-1 flex-row overflow-hidden rounded-full">
          {scale.map((c) => <View key={c} className="flex-1" style={{ backgroundColor: c }} />)}
        </View>
        <Text className="text-[12px] text-muted">{high}</Text>
      </View>
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        <Swatch color={WAITING_COLOR} label={t("leaderboard.legendWaiting")} />
        <Swatch color={colors.card} label={t("leaderboard.legendNone")} />
      </View>
    </View>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="h-3 w-3 rounded-[4px] border border-border-dark" style={{ backgroundColor: color }} />
      <Text className="text-[12px] text-muted">{label}</Text>
    </View>
  );
}

/** The commune tapped on the map: its place, or why it has none, and a way into it. */
function Picked({ slug, rank, rows, waiting }: { slug: string; rank: number; rows: Entry[]; waiting: string[] }) {
  const { t } = useI18n();
  const area = communeBySlug(slug);
  const entry = rank >= 0 ? rows[rank] : undefined;
  return (
    <View className="flex-row items-center gap-3 rounded-[24px] bg-card p-3">
      <View className="min-w-0 flex-1">
        <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>{entry?.name ?? area?.name ?? slug}</Text>
        <Text className="mt-0.5 text-[13px] leading-[18px] text-muted">
          {entry
            ? `${t("leaderboard.placeOf", { place: rank + 1, of: rows.length })} · ${entry.value} ${entry.unit}`
            : t(waiting.includes(slug) ? "leaderboard.waiting" : "leaderboard.none")}
        </Text>
      </View>
      <Button small label={t("leaderboard.openArea")} onPress={() => router.push(`/communities/${slug}`)} />
    </View>
  );
}
