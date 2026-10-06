import { boundingBox, distanceM, LEVELS } from "@lakay/db/rules";
import { Image } from "expo-image";
import { router } from "expo-router";
import { CalendarDays, Camera, CloudUpload, MapPin, Trophy, Users } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { CATEGORY_ICON } from "~/components/icons";
import { Text } from "~/components/text";
import { Avatar, Card, Divider, IconTile, Notice, ProgressBar, Row, Screen, Section, Stat } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatNumber, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, lastKnownPosition } from "~/lib/location";
import { usePendingReports } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const NEARBY_RADIUS_M = 3000;

export default function Home() {
  const { t } = useI18n();
  const me = trpc.me.get.useQuery();
  const pending = usePendingReports(false);
  const [here, setHere] = useState<Coords | null>(null);

  useEffect(() => {
    lastKnownPosition().then(setHere).catch(() => undefined);
  }, []);

  const box = useMemo(() => (here ? boundingBox(here, NEARBY_RADIUS_M) : null), [here]);
  const upcoming = trpc.cleanups.upcoming.useQuery({ communityId: me.data?.communityId ?? undefined });
  const hotspots = trpc.reports.inBounds.useQuery(box!, { enabled: Boolean(box) });
  const recent = trpc.cleanups.recent.useQuery();
  const ranking = trpc.leaderboard.communities.useQuery({ period: "month" });

  const rank = ranking.data?.findIndex((r) => r.communityId === me.data?.communityId) ?? -1;
  const refreshing = me.isRefetching || upcoming.isRefetching || recent.isRefetching;
  const refresh = () => Promise.all([me.refetch(), upcoming.refetch(), recent.refetch(), hotspots.refetch(), ranking.refetch()]);

  // One list, nearest first: cleanups people can join, then hotspots waiting for one.
  const nearby = useMemo(() => {
    const dist = (p: { lat: number; lng: number }) => (here ? distanceM(here, p) : null);
    const events = (upcoming.data ?? []).map((c) => ({ kind: "cleanup" as const, item: c, d: dist(c) }));
    const spots = (hotspots.data ?? [])
      .filter((r) => r.status === "open")
      .map((r) => ({ kind: "report" as const, item: r, d: dist(r) }));
    return [...events.slice(0, 3), ...spots.sort((a, b) => (a.d ?? 0) - (b.d ?? 0)).slice(0, 3)];
  }, [upcoming.data, hotspots.data, here]);

  const m = me.data;
  const level = m?.level;
  const next = level && level.next !== null ? LEVELS[level.index + 1] : null;
  const progress =
    m && level && level.next !== null
      ? (m.points - LEVELS[level.index]!.min) / (level.next - LEVELS[level.index]!.min)
      : 1;

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      {/* Greeting */}
      <View className="flex-row items-center gap-3 pt-1">
        <Pressable onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel={t("tabs.profile")} hitSlop={6}>
          <Avatar name={m?.name ?? ""} seed={m?.id} size={46} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-[20px] font-extrabold text-ink">{t("homeX.hi", { name: m?.name.split(" ")[0] ?? "" })}</Text>
          <View className="flex-row items-center gap-1">
            <MapPin color={colors.muted} size={13} />
            <Text className="text-[13px] font-semibold text-muted">{m?.communityName}</Text>
          </View>
        </View>
      </View>

      {/* Impact */}
      <View className="gap-4 rounded-3xl bg-primary-dark p-5">
        <View className="flex-row items-center justify-between">
          <Text className="text-[13px] font-bold uppercase tracking-widest text-white/60">{t("home.yourImpact")}</Text>
          {level ? (
            <View className="rounded-full bg-gold px-3 py-1">
              <Text className="text-[12px] font-extrabold text-primary-dark">
                {t("homeX.levelPill", { n: level.index + 1, name: t(`levels.${level.key}`) })}
              </Text>
            </View>
          ) : null}
        </View>
        <View className="flex-row items-baseline gap-2">
          <Text className="text-[52px] font-extrabold leading-[58px] tracking-tight text-white">
            {formatNumber(m?.points ?? 0)}
          </Text>
          <Text className="text-base font-bold text-white/70">{t("common.points")}</Text>
        </View>
        <View className="gap-2">
          <ProgressBar value={progress} light />
          {next && level?.next != null && m ? (
            <Text className="text-[12px] font-semibold text-white/60">
              {t("homeX.toNext", { n: level.next - m.points, level: t(`levels.${next.key}`) })}
            </Text>
          ) : null}
        </View>
        <View className="h-px bg-white/10" />
        <View className="flex-row">
          <Stat light value={m?.stats.cleanups ?? 0} label={t("home.cleanups")} />
          <Stat light value={m?.stats.reports ?? 0} label={t("home.reports")} />
          <Stat light value={m?.stats.organized ?? 0} label={t("homeX.organized")} />
        </View>
      </View>

      {/* Quick actions */}
      <View className="flex-row gap-3">
        <QuickAction
          icon={<Camera color={colors.red} size={24} />}
          tone="red"
          label={t("action.report")}
          onPress={() => router.push("/report/new")}
        />
        <QuickAction
          icon={<Users color={colors.primary} size={24} />}
          tone="green"
          label={t("action.organize")}
          onPress={() => router.push("/cleanup/new")}
        />
      </View>

      {pending > 0 ? (
        <View className="flex-row items-center gap-3 rounded-2xl bg-amber-soft px-4 py-3">
          <CloudUpload color={colors.amber} size={20} />
          <Text className="flex-1 font-semibold text-amber">{t("home.pendingUploads", { n: pending })}</Text>
        </View>
      ) : null}

      {/* Community rank */}
      <Card onPress={() => router.push("/leaderboard")} className="py-1">
        <Row
          icon={<IconTile tone="gold" icon={<Trophy color={colors.amber} size={22} />} />}
          title={m?.communityName ?? ""}
          subtitle={rank >= 0 ? t("homeX.rank", { rank: rank + 1 }) : t("homeX.rankNone")}
          onPress={() => router.push("/leaderboard")}
        />
      </Card>

      {/* Nearby */}
      <Section
        title={t("homeX.nearby")}
        action={
          <Pressable onPress={() => router.push("/map")} hitSlop={8}>
            <Text className="text-[14px] font-bold text-primary">{t("homeX.seeMap")}</Text>
          </Pressable>
        }
      >
        {nearby.length === 0 ? (
          <Notice tone="muted">{t("homeX.noNearby")}</Notice>
        ) : (
          <Card className="py-1">
            {nearby.map((n, i) => (
              <View key={`${n.kind}-${n.item.id}`}>
                {i > 0 ? <Divider /> : null}
                {n.kind === "cleanup" ? (
                  <Row
                    icon={<IconTile tone="blue" icon={<CalendarDays color={colors.blue} size={22} />} />}
                    title={n.item.title}
                    subtitle={[formatWhen(n.item.startsAt), n.d !== null ? formatDistance(n.d) : null]
                      .filter(Boolean)
                      .join(" · ")}
                    onPress={() => router.push(`/cleanup/${n.item.id}`)}
                  />
                ) : (
                  <ReportRow report={n.item} distance={n.d} />
                )}
              </View>
            ))}
          </Card>
        )}
      </Section>

      {/* Before / after */}
      {recent.data && recent.data.length > 0 ? (
        <Section
          title={t("home.recentWins")}
          action={
            <Pressable onPress={() => router.push("/impact")} hitSlop={8}>
              <Text className="text-[14px] font-bold text-primary">{t("gallery.seeAll")}</Text>
            </Pressable>
          }
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 pr-5" className="-mr-5">
            {recent.data.map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cleanup/${c.id}`)} className="w-72 gap-2.5 rounded-3xl bg-card p-2.5 active:opacity-80">
                <View className="flex-row gap-1.5">
                  <Image source={{ uri: resolveMediaUrl(c.beforeUrl) }} style={thumb} contentFit="cover" />
                  <Image source={{ uri: resolveMediaUrl(c.afterUrl) }} style={thumb} contentFit="cover" />
                </View>
                <View className="px-1.5 pb-1">
                  <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>{c.title}</Text>
                  {c.bagsCollected ? (
                    <Text className="text-[13px] text-muted">{c.bagsCollected} {t("cleanupX.bags").toLowerCase()}</Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}
    </Screen>
  );
}

function ReportRow({
  report,
  distance,
}: {
  report: { id: string; category: keyof typeof CATEGORY_ICON; severity: "small" | "medium" | "large" };
  distance: number | null;
}) {
  const { t } = useI18n();
  const Icon = CATEGORY_ICON[report.category];
  return (
    <Row
      icon={<IconTile tone="red" icon={<Icon color={colors.red} size={22} />} />}
      title={t(`report.categories.${report.category}`)}
      subtitle={[distance !== null ? formatDistance(distance) : null, t(`report.severities.${report.severity}`)]
        .filter(Boolean)
        .join(" · ")}
      onPress={() => router.push(`/report/${report.id}`)}
    />
  );
}

function QuickAction({ icon, tone, label, onPress }: { icon: React.ReactNode; tone: "red" | "green"; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-1 gap-3 rounded-3xl bg-card p-4 active:scale-[0.98] active:opacity-90">
      <IconTile tone={tone} icon={icon} />
      <Text className="text-[15px] font-bold leading-5 text-ink">{label}</Text>
    </Pressable>
  );
}

const thumb = { height: 120, flex: 1, borderRadius: 18, backgroundColor: colors.border };
