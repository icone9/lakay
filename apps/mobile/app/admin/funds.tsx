import { router } from "expo-router";
import { useState } from "react";
import { AdminGate } from "~/components/admin-gate";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function FundAccounts() { return <AdminGate><Accounts /></AdminGate>; }
function Accounts() {
  const { t, errorText } = useI18n(); const accountId = authClient.useSession().data?.user.id ?? ""; const [search, setSearch] = useState("");
  const query = trpc.funds.accounts.useInfiniteQuery({ accountId, search }, { enabled: Boolean(accountId), getNextPageParam: p => p.nextCursor ?? undefined });
  return <Screen><Header /><Title>{t("funds.adminTitle")}</Title><Notice>{t("funds.manualOnly")}</Notice><Button label={t("funds.operations")} variant="secondary" onPress={() => router.push("/funds/operations")} />
    <Field label={t("funds.searchCampaign")} value={search} onChangeText={setSearch} maxLength={80} />
    {query.isPending ? <Loading /> : null}{query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.data?.pages.flatMap(p => p.items).map(c => <Card key={c.id} className="gap-2"><Text className="font-display text-[24px] text-ink">{c.title}</Text><Body muted>{t(`campaigns.status.${c.status}`)}</Body><Button small label={t("funds.openAccount")} onPress={() => router.push(`/funds/${c.id}`)} /></Card>)}
    {query.hasNextPage ? <Button small label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
