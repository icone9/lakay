import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AdminGate } from "~/components/admin-gate";
import { Body, Button, Card, Chip, Header, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function ProviderReview() { return <AdminGate><Queue /></AdminGate>; }
function Queue() {
  const { t, errorText } = useI18n(); const accountId = authClient.useSession().data?.user.id ?? '';
  const [status, setStatus] = useState<'submitted' | 'approved' | 'suspended'>('submitted');
  const query = trpc.providers.reviewQueue.useInfiniteQuery({ accountId, status }, { getNextPageParam: p => p.nextCursor ?? undefined });
  return <Screen><Header /><Title>{t("providers.adminTitle")}</Title><Body muted>{t("providers.reviewChecklist")}</Body>
    <View className="flex-row flex-wrap gap-2">{(['submitted', 'approved', 'suspended'] as const).map(s => <Chip key={s} label={t(`providers.status.${s}`)} selected={s === status} onPress={() => setStatus(s)} />)}</View>
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.isPending ? <Body muted>{t("common.loading")}</Body> : !query.error && !query.data?.pages[0]?.items.length ? <Body muted>{t("providers.reviewEmpty")}</Body> : null}
    {query.data?.pages.flatMap(p => p.items).map(p => <Card key={p.id} className="gap-3"><Text className="font-display text-[24px] text-ink">{p.name}</Text>{p.ownerId === accountId ? <Notice tone="amber">{t("providers.independent")}</Notice> : null}<Button label={t("providers.reviewOpen")} variant="secondary" onPress={() => router.push(`/providers/${p.id}`)} /></Card>)}
    {query.hasNextPage ? <Button label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
    <Button label={t("teams.refresh")} variant="ghost" loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
