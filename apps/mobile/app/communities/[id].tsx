import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Emoji } from "~/components/emoji";
import { HaitiMap } from "~/components/haiti-map";
import { neighboursOf } from "@lakay/db/haiti-map";
import { SiteLine } from "~/components/sites";
import { TeamCard } from "~/components/teams";
import { Body, Button, Card, Chip, Header, Loading, Notice, ProgressBar, Screen, Section, SeeAll, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { resolveMediaUrl } from "~/lib/config";
import { formatDay, formatNumber, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Rank = { place: number; of: number } | null;

/**
 * One area (komin): how it ranks three ways, residents' weekly cleanliness vote, the
 * before/after album of its verified cleanups, what is planned, and who works there.
 */
export default function AreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useI18n();
  const area = trpc.communities.get.useQuery({ id });
  const album = trpc.cleanups.directory.useInfiniteQuery({ communityId: id, scope: "verified" }, { getNextPageParam: (p) => p.nextCursor ?? undefined });
  const upcoming = trpc.cleanups.directory.useQuery({ communityId: id, scope: "upcoming" });
  const teams = trpc.teams.list.useQuery({ communityId: id });
  const providers = trpc.providers.list.useQuery({ communityId: id });
  const sites = trpc.communities.sites.useQuery({ id });

  if (area.isPending) return <Loading />;
  const d = area.data;
  if (!d) return <Screen><Header /><Notice tone="red">{errorText(area.error)}</Notice><Button label={t("common.retry")} onPress={() => { void area.refetch(); }} /></Screen>;

  const photos = album.data?.pages.flatMap((p) => p.items).filter((c) => c.beforeUrl || c.afterUrl) ?? [];
  const p = d.progress;
  const around = neighboursOf(d.id);
  const refresh = async () => { await Promise.all([area.refetch(), album.refetch(), upcoming.refetch(), teams.refetch(), providers.refetch(), sites.refetch()]); };

  return (
    <Screen refreshControl={<RefreshControl refreshing={area.isRefetching} onRefresh={refresh} tintColor={colors.ink} />}>
      <Header title={t("area.title")} />
      <View className="gap-1">
        <Title>{d.name}</Title>
        <Text className="text-[15px] font-semibold text-lime-deep">{[d.department, d.official !== d.name ? d.official : null].filter(Boolean).join(" · ")}</Text>
        <Body muted>{t("area.totals", { cleanups: formatNumber(d.totals.cleanups), bags: formatNumber(d.totals.bags) })}</Body>
      </View>

      {/* Three ways to rank, this month */}
      <View className="gap-2.5">
        <Text className="text-[13px] font-bold uppercase tracking-[1.5px] text-muted">{t("area.month")}</Text>
        <View className="flex-row gap-2.5">
          <Score bg={colors.lime} label={t("area.progress")} value={p.score === null ? t("area.none") : t("area.progressOf", { n: p.score })} rank={d.ranks.progress} />
          <Score bg={colors.cyan} label={t("area.vote")} value={d.vote.month === null ? t("area.none") : t("area.voteValue", { n: d.vote.month.toFixed(1) })} sub={t("area.voters", { n: d.vote.monthVoters })} rank={d.ranks.vote} />
          <Score bg={colors.orange} label={t("area.points")} value={formatNumber(d.points.month)} sub={t("area.pointsSub", { n: d.points.contributors })} rank={d.ranks.points} />
        </View>
      </View>

      <Card className="gap-3">
        <Text className="font-display text-[18px] text-ink">{t("area.signals")}</Text>
        {p.score === null ? <Body muted>{t("area.progressNone")}</Body> : null}
        <Signal label={t("area.cleanedRate")} value={p.reported ? `${p.cleaned} / ${p.reported}` : t("area.none")} ratio={p.reported ? p.cleaned / p.reported : null} />
        <Signal label={t("area.cleanups")} value={formatNumber(p.verifiedCleanups)} ratio={null} />
        <Signal label={t("area.openTrash")} value={formatNumber(p.openReports)} ratio={null} />
        <Signal label={t("area.sitesWorking")} value={p.activeSites ? `${p.workingSites} / ${p.activeSites}` : t("area.none")} ratio={p.activeSites ? p.workingSites / p.activeSites : null} />
      </Card>

      <Section title={t("area.where")}>
        <HaitiMap selected={d.id} height={220} onSelect={(slug) => { if (slug !== d.id) router.push(`/communities/${slug}`); }} />
        {around.length ? (
          <View className="gap-2">
            <Text className="text-[13px] font-bold text-muted">{t("area.around")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {around.map((s) => <Chip key={s.id} label={s.name} onPress={() => router.push(`/communities/${s.id}`)} />)}
            </View>
          </View>
        ) : null}
      </Section>

      <Rate areaId={d.id} areaName={d.name} onVoted={() => { void area.refetch(); }} />

      <Section title={t("area.album")}>
        {album.isPending ? <Loading /> : photos.length === 0 ? <Body muted>{t("area.albumEmpty")}</Body> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 pr-5" className="-mr-5">
            {photos.map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cleanup/${c.id}`)} accessibilityRole="button" accessibilityLabel={c.title} className="w-[260px] gap-2 rounded-[24px] bg-card p-2 active:opacity-90">
                <View className="flex-row gap-1.5">
                  <Shot url={c.beforeUrl} label={t("cleanup.before")} tone={colors.red} />
                  <Shot url={c.afterUrl} label={t("cleanup.after")} tone={colors.primary} />
                </View>
                <View className="px-1.5 pb-1">
                  <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>{c.title}</Text>
                  <Text className="text-[12px] text-muted">{[c.verifiedAt ? formatDay(c.verifiedAt) : null, c.bagsCollected ? t("gallery.bags_n", { n: c.bagsCollected }) : null].filter(Boolean).join(" · ")}</Text>
                </View>
              </Pressable>
            ))}
            {album.hasNextPage ? <View className="justify-center"><Button small variant="secondary" label={t("area.more")} loading={album.isFetchingNextPage} onPress={() => { void album.fetchNextPage(); }} /></View> : null}
          </ScrollView>
        )}
      </Section>

      <Section title={t("area.upcoming")} action={<SeeAll label={t("area.organize")} onPress={() => router.push("/cleanup/new")} />}>
        {upcoming.isPending ? <Loading /> : (upcoming.data?.items.length ?? 0) === 0 ? <Body muted>{t("area.upcomingEmpty")}</Body> :
          upcoming.data!.items.slice(0, 5).map((c) => (
            <Card key={c.id} onPress={() => router.push(`/cleanup/${c.id}`)} className="gap-1">
              <Text className="text-[16px] font-bold text-ink" numberOfLines={2}>{c.title}</Text>
              <Text className="text-[13px] text-muted">{[formatWhen(c.startsAt), c.teamName, t("gallery.people_n", { n: c.participants })].filter(Boolean).join(" · ")}</Text>
            </Card>
          ))}
      </Section>

      <Section title={t("area.teams")}>
        {teams.isPending ? <Loading /> : (teams.data?.items.length ?? 0) === 0 ? <Body muted>{t("area.teamsEmpty")}</Body> : teams.data!.items.slice(0, 6).map((team) => <TeamCard key={team.id} team={team} />)}
      </Section>

      <Section title={t("area.providers")}>
        {providers.isPending ? <Loading /> : (providers.data?.items.length ?? 0) === 0 ? <Body muted>{t("area.providersEmpty")}</Body> :
          providers.data!.items.map((c) => (
            <Card key={c.id} onPress={() => router.push(`/providers/${c.id}`)} className="gap-1">
              <Text className="font-display text-[20px] text-ink">{c.name}</Text>
              <Body muted>{c.serviceAreas.find((a) => a.communityId === id)?.details || c.description}</Body>
            </Card>
          ))}
      </Section>

      <Section title={t("area.sites")}>
        {sites.isPending ? <Loading /> : (sites.data?.length ?? 0) === 0 ? <Body muted>{t("area.sitesEmpty")}</Body> :
          sites.data!.map((s) => <Card key={s.id} onPress={() => router.push(`/sites/${s.id}`)}><SiteLine site={s} /></Card>)}
      </Section>
    </Screen>
  );
}

function Score({ bg, label, value, sub, rank }: { bg: string; label: string; value: string; sub?: string; rank: Rank }) {
  const { t } = useI18n();
  return (
    <View style={{ backgroundColor: bg }} className="min-h-[132px] flex-1 justify-between gap-2 rounded-[24px] p-3.5">
      <Text className="text-[12px] font-bold text-ink" numberOfLines={1}>{label}</Text>
      <View>
        <Text className="font-display text-[22px] leading-[26px] text-ink" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        {sub ? <Text className="text-[11px] font-semibold text-ink/70" numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text className="text-[12px] font-bold text-ink">{rank ? t("area.rank", rank) : t("area.unranked")}</Text>
    </View>
  );
}

function Signal({ label, value, ratio }: { label: string; value: string; ratio: number | null }) {
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-[14px] text-ink">{label}</Text>
        <Text className="text-[14px] font-bold text-ink">{value}</Text>
      </View>
      {ratio !== null ? <ProgressBar value={ratio} color={colors.primary} /> : null}
    </View>
  );
}

/** The weekly 1–5 vote. Only residents can vote, for the area they live in. */
function Rate({ areaId, areaName, onVoted }: { areaId: string; areaName: string; onVoted: () => void }) {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const mine = trpc.communities.myVote.useQuery(undefined, { enabled: signedIn });
  const vote = trpc.communities.vote.useMutation();
  const utils = trpc.useUtils();
  const [error, setError] = useState<string | null>(null);

  if (!signedIn) {
    return <Card className="gap-3"><Text className="font-display text-[18px] text-ink">{t("area.rateTitle")}</Text><Body muted>{t("area.rateSignIn")}</Body>
      <Button small variant="secondary" label={t("gallery.join")} onPress={() => router.push({ pathname: "/sign-in", params: { returnTo: `/communities/${areaId}` } })} /></Card>;
  }
  if (!mine.data) return null;
  if (mine.data.communityId !== areaId) return <Notice tone="blue">{t("area.rateNotHome", { name: areaName })}</Notice>;
  const current = mine.data.votedFor === areaId ? mine.data.score : null;

  async function rate(score: number) {
    setError(null);
    try { await vote.mutateAsync({ score }); await Promise.all([utils.communities.myVote.invalidate(), utils.communities.ranking.invalidate()]); onVoted(); }
    catch (e) { setError(errorText(e)); }
  }
  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-2"><Emoji name="broom" size={24} /><Text className="flex-1 font-display text-[18px] text-ink">{t("area.rateTitle")}</Text></View>
      <View className="flex-row gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} disabled={vote.isPending} onPress={() => { void rate(n); }} accessibilityRole="button" accessibilityState={{ selected: current === n }}
            accessibilityLabel={`${n} / 5 · ${t(`area.rateLabels.${n}` as never)}`}
            className={`min-h-[64px] flex-1 items-center justify-center gap-0.5 rounded-[18px] active:opacity-80 ${current === n ? "bg-ink" : "bg-background"}`}>
            <Text className={`font-display text-[22px] ${current === n ? "text-lime" : "text-ink"}`}>{n}</Text>
            <Text className={`text-center text-[10px] font-semibold leading-[12px] ${current === n ? "text-white" : "text-muted"}`} numberOfLines={2}>{t(`area.rateLabels.${n}` as never)}</Text>
          </Pressable>
        ))}
      </View>
      {current ? <Text className="text-[13px] font-semibold text-lime-deep">{t("area.rateSaved", { n: current })}</Text> : null}
      <Body muted>{t("area.rateHint")}</Body>
      {error ? <Notice tone="red">{error}</Notice> : null}
    </Card>
  );
}

function Shot({ url, label, tone }: { url: string | null; label: string; tone: string }) {
  return (
    <View className="flex-1">
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ aspectRatio: 1, borderRadius: 16, backgroundColor: colors.surface }} contentFit="cover" />
      <View style={{ backgroundColor: tone }} className="absolute left-1.5 top-1.5 rounded-full px-2 py-0.5">
        <Text className="text-[10px] font-bold text-white">{label}</Text>
      </View>
    </View>
  );
}
