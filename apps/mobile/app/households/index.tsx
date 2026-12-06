import { router } from "expo-router";
import { HouseholdGate } from "~/components/household-gate";
import { Body, Button, Card, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function Households() { return <HouseholdGate>{accountId => <List key={accountId} accountId={accountId} />}</HouseholdGate>; }
function List({ accountId }: { accountId: string }) {
  const { t, errorText } = useI18n(); const query = trpc.households.mine.useInfiniteQuery({ accountId }, { getNextPageParam: p => p.nextCursor ?? undefined });
  const rows = query.data?.pages.flatMap(p => p.items) ?? [];
  return <Screen><Header /><Title>{t("households.title")}</Title><Button label={t("households.addresses")} variant="secondary" onPress={() => router.push('/households/addresses')} /><Button label={t("providers.discover")} variant="lime" onPress={() => router.push('/providers')} />
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}{query.isPending ? <Loading /> : !rows.length && !query.error ? <Body muted>{t("households.noRequests")}</Body> : null}
    {rows.map(r => <Card key={r.id} className="gap-2"><Text className="font-display text-[24px] text-ink">{r.provider.name}</Text><Body>{r.plan.name} · {r.address.label}</Body><Body muted>{t(`households.status.${r.status}`)}</Body><Button label={t("households.open")} variant="secondary" onPress={() => router.push(`/households/${r.id}`)} /></Card>)}
    {query.hasNextPage ? <Button label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
    <Button label={t("teams.refresh")} variant="ghost" loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
