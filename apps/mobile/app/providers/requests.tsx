import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { HouseholdGate } from "~/components/household-gate";
import { Body, Button, Card, Chip, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function ProviderRequests() {
  const { providerId } = useLocalSearchParams<{ providerId?: string }>();
  if (!providerId || !/^[\w-]{1,64}$/.test(providerId)) return <Redirect href="/providers" />;
  return <HouseholdGate returnTo={`/providers/${providerId}`}>{accountId => <Inbox key={`${accountId}:${providerId}`} accountId={accountId} providerId={providerId} />}</HouseholdGate>;
}
function Inbox({ accountId, providerId }: { accountId: string; providerId: string }) {
  const { t, errorText } = useI18n(); const [status, setStatus] = useState<'requested' | 'awaiting_payment' | 'declined' | 'cancelled'>('requested');
  const query = trpc.households.inbox.useInfiniteQuery({ accountId, providerId, status }, { getNextPageParam: p => p.nextCursor ?? undefined }); const rows = query.data?.pages.flatMap(p => p.items) ?? [];
  return <Screen><Header /><Title>{t("households.inbox")}</Title><View className="flex-row flex-wrap gap-2">{(['requested','awaiting_payment','declined','cancelled'] as const).map(s => <Chip key={s} label={t(`households.status.${s}`)} selected={status === s} onPress={() => setStatus(s)} />)}</View>
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}{query.isPending ? <Loading /> : !rows.length && !query.error ? <Body muted>{t("households.inboxEmpty")}</Body> : null}
    {rows.map(r => <Card key={r.id} className="gap-2"><Text className="font-display text-[23px] text-ink">{r.address.contactName}</Text><Body>{r.address.street} · {r.plan.name}</Body><Body muted>{t("households.proposedStart")}: {r.startDate}</Body><Button label={t("households.open")} variant="secondary" onPress={() => router.push(`/households/${r.id}`)} /></Card>)}
    {query.hasNextPage ? <Button label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
    <Button label={t("teams.refresh")} variant="ghost" loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
