import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { TeamCard } from "~/components/teams";
import { Body, Button, Chip, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

export default function TeamDirectory() {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id;
  const me = trpc.me.get.useQuery(undefined, { enabled: Boolean(accountId) });
  const [mine, setMine] = useState(false);
  const [local, setLocal] = useState(false);
  const directory = trpc.teams.list.useInfiniteQuery({ communityId: local ? me.data?.communityId ?? undefined : undefined }, { getNextPageParam: p => p.nextCursor ?? undefined });
  const own = trpc.teams.mine.useQuery({ accountId: accountId ?? "" }, { enabled: Boolean(accountId) });
  const query = mine ? own : directory;
  const rows = mine ? own.data ?? [] : directory.data?.pages.flatMap(p => p.items) ?? [];
  return <Screen footer={<Button label={t("teams.create")} variant="lime" onPress={() => router.push("/teams/new")} />}>
    <Header /><Title>{t("teams.title")}</Title><Body muted>{t("teams.intro")}</Body>
    <View className="flex-row flex-wrap gap-2"><Chip label={t("teams.discover")} selected={!mine} onPress={() => setMine(false)} />{accountId ? <Chip label={t("teams.mine")} selected={mine} onPress={() => setMine(true)} /> : null}</View>
    {!mine && me.data?.communityId ? <View className="flex-row flex-wrap gap-2"><Chip label={t("teams.all")} selected={!local} onPress={() => setLocal(false)} /><Chip label={me.data.communityName ?? ""} selected={local} onPress={() => setLocal(true)} /></View> : null}
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.isPending ? <Loading /> : rows.length === 0 && !query.error ? <Body muted>{t(mine ? "teams.mineEmpty" : "teams.empty")}</Body> : null}
    {rows.map(team => <TeamCard key={team.id} team={team} />)}
    {!mine && directory.hasNextPage ? <Button small variant="secondary" label={t("teams.more")} loading={directory.isFetchingNextPage} onPress={() => { void directory.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
