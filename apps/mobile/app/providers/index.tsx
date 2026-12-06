import { communeBySlug, searchCommunes } from "@lakay/db/places";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Body, Button, Card, Chip, Field, Header, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function Providers() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const accountId = authClient.useSession().data?.user.id;
  return <Directory key={`${accountId ?? "guest"}:${view}`} accountId={accountId} initialMine={view === "mine" && Boolean(accountId)} />;
}
function Directory({ accountId, initialMine }: { accountId?: string; initialMine: boolean }) {
  const { t, errorText } = useI18n();
  const [mine, setMine] = useState(initialMine); const [communityId, setCommunityId] = useState<string | undefined>(); const [search, setSearch] = useState("");
  const list = trpc.providers.list.useInfiniteQuery({ communityId }, { getNextPageParam: p => p.nextCursor ?? undefined });
  const own = trpc.providers.mine.useQuery({ accountId: accountId ?? '' }, { enabled: Boolean(accountId) });
  const query = mine ? own : list; const rows = mine ? own.data ?? [] : list.data?.pages.flatMap(p => p.items.map(item => ({ ...item, status: null }))) ?? [];
  return <Screen footer={<Button label={t("providers.create")} variant="lime" onPress={() => router.push('/providers/new')} />}>
    <Header /><Title>{t("providers.title")}</Title><Body muted>{t("providers.intro")}</Body><Notice>{t("providers.phase")}</Notice>
    {accountId ? <Button label={t("households.title")} variant="secondary" onPress={() => router.push("/households")} /> : null}
    <View className="flex-row flex-wrap gap-2"><Chip label={t("providers.discover")} selected={!mine} onPress={() => setMine(false)} />{accountId ? <Chip label={t("providers.mine")} selected={mine} onPress={() => setMine(true)} /> : null}</View>
    {!mine ? <View className="gap-3"><Chip label={communityId ? communeBySlug(communityId)?.name ?? communityId : t("providers.all")} selected={!communityId} onPress={() => setCommunityId(undefined)} /><Field label={t("providers.search")} value={search} onChangeText={setSearch} />
      {search.trim() ? searchCommunes(search).slice(0, 8).map(c => <Chip key={c.slug} label={`${c.name} · ${c.department}`} onPress={() => { setCommunityId(c.slug); setSearch(''); }} />) : null}</View> : null}
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.isPending ? <Body muted>{t("common.loading")}</Body> : !rows.length && !query.error ? <Body muted>{t(mine ? "providers.mineEmpty" : "providers.empty")}</Body> : null}
    {rows.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.name} onPress={() => router.push(`/providers/${p.id}`)}><Card className="gap-2"><Text className="font-display text-[24px] text-ink">{p.name}</Text><Body muted>{p.description}</Body>
      <Body>{p.serviceAreas.map(a => communeBySlug(a.communityId)?.name ?? a.communityId).join(' · ')}</Body>{p.status ? <Body muted>{t(`providers.status.${p.status}`)}</Body> : null}</Card></Pressable>)}
    {!mine && list.hasNextPage ? <Button small label={t("teams.more")} loading={list.isFetchingNextPage} onPress={() => { void list.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
