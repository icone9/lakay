import { router } from "expo-router";
import { campaignMoney } from "~/components/campaigns";
import { Body, Button, Card, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function MyClaims() {
  const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id;
  const query = trpc.claims.mine.useInfiniteQuery({ accountId: accountId ?? "" }, { enabled: Boolean(accountId), getNextPageParam: p => p.nextCursor ?? undefined });
  const rows = query.data?.pages.flatMap(p => p.items) ?? [];
  return <Screen><Header /><Title>{t("claims.mine")}</Title><Body muted>{t("claims.mineIntro")}</Body>
    {session.isPending ? <Loading /> : !accountId ? <Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /> : <>
      {query.isPending ? <Loading /> : null}{query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
      {rows.map(c => <Card key={c.id} className="gap-3"><Text className="font-display text-[22px] text-ink">{c.campaignTitle}</Text><Body>{t(`claims.status.${c.status}`)}</Body><Body>{t("claims.requested")}: {campaignMoney(c.requestedMinor)}</Body>{c.status === "approved" ? <Body>{t("claims.approvedAmount")}: {campaignMoney(c.approvedMinor)}</Body> : null}<Button small variant="secondary" label={t("claims.open")} onPress={() => router.push(`/claims/${c.id}`)} /></Card>)}
      {!query.isPending && !query.error && !rows.length ? <Body muted>{t("claims.mineEmpty")}</Body> : null}
      {query.hasNextPage ? <Button small label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
      <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
    </>}
  </Screen>;
}
