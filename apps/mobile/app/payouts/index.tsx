import { router } from "expo-router";
import { campaignMoney } from "~/components/campaigns";
import { Body, Button, Card, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function MyPayouts() {
  const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id ?? "";
  const query = trpc.funds.mine.useInfiniteQuery({ accountId }, { enabled: Boolean(accountId), getNextPageParam: p => p.nextCursor ?? undefined });
  const rows = query.data?.pages.flatMap(p => p.items) ?? [];
  return <Screen><Header /><Title>{t("funds.mine")}</Title><Body muted>{t("funds.mineIntro")}</Body>
    {session.isPending ? <Loading /> : !accountId ? <Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /> : <>
      {query.isPending ? <Loading /> : null}{query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
      {rows.map(p => <Card key={p.id} className="gap-2"><Text className="font-display text-[24px] text-ink">{campaignMoney(p.amountMinor)}</Text><Body>{p.campaignTitle}</Body><Body>{t(`funds.status.${p.status}`)}</Body><Button small label={t("funds.openPayout")} onPress={() => router.push(`/payouts/${p.id}`)} /></Card>)}
      {!rows.length && !query.isPending && !query.error ? <Body muted>{t("funds.empty")}</Body> : null}
      {query.hasNextPage ? <Button small label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
      <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
    </>}
  </Screen>;
}
