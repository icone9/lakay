import { boundingBox, distanceM, LEVELS } from "@lakay/db/rules";
import { Image } from "expo-image";
import { router } from "expo-router";
import { CalendarDays, ChevronRight, CloudUpload } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { TeamHomeLink } from "~/components/teams";
import { FollowingHomeLink } from "~/components/place-following";
import { NotificationsBell } from "~/components/notifications-bell";
import { Text } from "~/components/text";
import {
  Avatar,
  Button,
  Card,
  Divider,
  EmptyState,
  Headline,
  IconTile,
  PointsChip,
  Press3D,
  ProgressBar,
  Row,
  Screen,
  Section,
  SeeAll,
} from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, lastKnownPosition } from "~/lib/location";
import { usePendingReports } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const NEARBY_RADIUS_M = 3000;

export default function Home() {
  const { t } = useI18n();
  const utils = trpc.useUtils();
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

  const refreshing = me.isRefetching || upcoming.isRefetching || recent.isRefetching;
  const refresh = async () => {
    await Promise.all([me.refetch(), upcoming.refetch(), recent.refetch(), ...(box ? [hotspots.refetch()] : []), utils.following.invalidate()]);
  };

  const next = upcoming.data?.[0];
  const spots = useMemo(
    () =>
      (hotspots.data ?? [])
        .filter((r) => r.status === "open")
        .map((r) => ({ ...r, d: here ? distanceM(here, r) : null }))
        .sort((a, b) => (a.d ?? 0) - (b.d ?? 0))
        .slice(0, 3),
    [hotspots.data, here],
  );

  const m = me.data;
  const level = m?.level;
  const nextLevel = level && level.next !== null ? LEVELS[level.index + 1] : null;
  const progress =
    m && level && level.next !== null ? (m.points - LEVELS[level.index]!.min) / (level.next - LEVELS[level.index]!.min) : 1;

  return (
    <Screen tabBar refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} />}>
      {/* Greeting + points */}
      <View className="flex-row items-center gap-3 pt-1">
        <Pressable onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel={t("tabs.profile")} hitSlop={6}>
          <Avatar name={m?.name ?? ""} seed={m?.id} size={48} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-[13px] text-muted">{t("homeX.hello")}</Text>
          <Text className="text-[17px] font-bold text-ink" numberOfLines={1}>{m?.name}</Text>
        </View>
        <NotificationsBell />
        <PointsChip points={m?.points ?? 0} onPress={() => router.push("/profile")} />
      </View>

      {/* Headline */}
      <Headline lead={t("homeX.lead", { place: m?.communityName ?? "" })} accent={t("homeX.accent")} />

      {/* Next cleanup — the one thing to do */}
      {next ? (
        <Press3D face={colors.lime} radius={32} onPress={() => router.push(`/cleanup/${next.id}`)} accessibilityLabel={next.title}>
          <View className="min-h-[200px] flex-row overflow-hidden p-5">
            <View className="z-10 flex-1 justify-between gap-4">
              <View className="gap-3">
                <View className="flex-row items-center gap-1.5 self-start rounded-full bg-ink px-3 py-1.5">
                  <CalendarDays color={colors.lime} size={14} strokeWidth={2.5} />
                  <Text className="text-[12px] font-bold text-white">{formatWhen(next.startsAt)}</Text>
                </View>
                <Text className="font-display text-[26px] leading-[28px] text-ink" numberOfLines={2}>{next.title}</Text>
                <Text className="text-[14px] font-semibold text-ink/70">
                  {[t("homeX.going", { n: next.participants }), here ? formatDistance(distanceM(here, next)) : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View className="flex-row items-end justify-between gap-3">
                <View className="min-h-[44px] flex-row items-center gap-2 self-start rounded-full bg-ink py-2.5 pl-4 pr-3">
                  <Text className="text-[14px] font-bold text-white">{t("homeX.see")}</Text>
                  <ChevronRight color="#fff" size={16} strokeWidth={3} />
                </View>
                <Emoji name="broom" size={64} />
              </View>
            </View>
          </View>
        </Press3D>
      ) : (
        <View className="flex-row overflow-hidden rounded-[32px] bg-lime p-5">
          <View className="z-10 flex-1 gap-3">
            <Text className="font-display text-[24px] leading-[26px] text-ink">{t("homeX.noneTitle")}</Text>
            <Text className="text-[14px] font-semibold text-ink/70">{t("homeX.noneBody")}</Text>
            <View className="flex-row items-end justify-between gap-3">
              <View className="shrink"><Button small label={t("homeX.organizeCta")} onPress={() => router.push("/cleanup/new")} /></View>
              <Emoji name="seedling" size={56} />
            </View>
          </View>
        </View>
      )}

      {pending > 0 ? (
        <View className="flex-row items-center gap-3 rounded-2xl bg-orange-soft px-4 py-3">
          <CloudUpload color={colors.amber} size={20} />
          <Text className="flex-1 font-semibold text-amber">{t("home.pendingUploads", { n: pending })}</Text>
        </View>
      ) : null}

      <FollowingHomeLink />
      <TeamHomeLink />
      <Button label={t("providers.title")} variant="secondary" onPress={() => router.push("/providers")} />

      {/* What to do */}
      <Section title={t("homeX.whatToday")}>
        <View className="flex-row gap-2.5">
          <Tile bg={colors.orange} emoji="camera" title={t("homeX.tileReport")} sub={t("homeX.tileReportSub")} onPress={() => router.push("/report/new")} />
          <Tile bg={colors.purpleShadow} emoji="broom" title={t("homeX.tileOrganize")} sub={t("homeX.tileOrganizeSub")} onPress={() => router.push("/cleanup/new")} />
          <Tile bg={colors.cyan} emoji="worldMap" title={t("homeX.tileMap")} sub={t("homeX.tileMapSub")} onPress={() => router.push("/map")} />
        </View>
      </Section>

      {/* Where the bags go */}
      <Pressable onPress={() => router.push("/sites")} accessibilityRole="button" className="flex-row items-center gap-4 rounded-[28px] bg-purple-shadow p-5 active:opacity-90">
        <View className="flex-1 gap-1">
          <Text className="font-display text-[22px] leading-[26px] text-white">{t("sites.homeTitle")}</Text>
          <Text className="text-[14px] font-semibold leading-5 text-white/85">{t("sites.homeBody")}</Text>
          <View className="mt-2 self-start rounded-full bg-white px-4 py-2">
            <Text className="text-[14px] font-bold text-ink">{t("sites.homeCta")}</Text>
          </View>
        </View>
        <Emoji name="recyclingSymbol" size={76} />
      </Pressable>

      {/* Level */}
      {m && level ? (
        <Card onPress={() => router.push("/profile")} className="gap-3 p-5">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <Emoji name="glowingStar" size={26} />
              <Text className="text-[15px] font-bold text-ink">
                {t("homeX.levelPill", { n: level.index + 1, name: t(`levels.${level.key}`) })}
              </Text>
            </View>
            <Text className="font-display text-[18px] text-ink">{m.points}</Text>
          </View>
          <ProgressBar value={progress} color={colors.ink} />
          {nextLevel && level.next !== null ? (
            <Text className="text-[13px] text-muted">{t("homeX.toNext", { n: level.next - m.points, level: t(`levels.${nextLevel.key}`) })}</Text>
          ) : null}
        </Card>
      ) : null}

      {/* Trash nearby */}
      <Section title={t("homeX.nearby")} action={<SeeAll label={t("homeX.seeMap")} onPress={() => router.push("/map")} />}>
        {spots.length === 0 ? (
          <EmptyState emoji="seedling" message={t("homeX.noNearby")} />
        ) : (
          <Card className="px-4 py-1">
            {spots.map((r, i) => (
              <View key={r.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  icon={<IconTile tone="red" size={46} icon={<Emoji name="wastebasket" size={26} />} />}
                  title={t(`report.categories.${r.category}`)}
                  subtitle={[r.d !== null ? formatDistance(r.d) : null, t(`report.severities.${r.severity}`)].filter(Boolean).join(" · ")}
                  onPress={() => router.push(`/report/${r.id}`)}
                />
              </View>
            ))}
          </Card>
        )}
      </Section>

      {/* Wins */}
      {recent.data && recent.data.length > 0 ? (
        <Section title={t("home.recentWins")} action={<SeeAll label={t("gallery.seeAll")} onPress={() => router.push("/impact")} />}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 pr-5" className="-mr-5">
            {recent.data.map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cleanup/${c.id}`)} className="w-72 gap-3 rounded-[28px] bg-card p-2.5 active:opacity-80">
                <View className="flex-row gap-1.5">
                  <Image source={{ uri: resolveMediaUrl(c.beforeUrl) }} style={thumb} contentFit="cover" />
                  <Image source={{ uri: resolveMediaUrl(c.afterUrl) }} style={thumb} contentFit="cover" />
                </View>
                <Text className="px-2 pb-2 text-[16px] font-bold text-ink" numberOfLines={1}>{c.title}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}
    </Screen>
  );
}

function Tile({ bg, emoji, title, sub, onPress }: { bg: string; emoji: EmojiName; title: string; sub: string; onPress: () => void }) {
  return (
    <View className="flex-1">
      <Press3D face={bg} radius={24} onPress={onPress} accessibilityLabel={title}>
        <View className="min-h-[140px] gap-4 p-3">
          <Emoji name={emoji} size={42} />
          <View>
            <Text className={`text-[15px] font-bold ${bg === colors.purpleShadow ? "text-white" : "text-ink"}`}>{title}</Text>
            <Text className={`mt-1 text-[13px] leading-[18px] ${bg === colors.purpleShadow ? "text-white" : "text-ink"}`}>{sub}</Text>
          </View>
        </View>
      </Press3D>
    </View>
  );
}

const thumb = { height: 120, flex: 1, borderRadius: 20, backgroundColor: colors.surface };
