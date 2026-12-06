import { router } from "expo-router";
import { View } from "react-native";
import { Body, Button, Card, Loading, Notice, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

export function campaignMoney(minor: number) { return `${(minor / 100).toLocaleString("fr-HT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} HTG`; }
export function TeamCampaigns({ teamId, accountId, canOrganize }: { teamId: string; accountId: string | null; canOrganize: boolean }) {
  const { t, errorText } = useI18n();
  const approved = trpc.campaigns.list.useInfiniteQuery({ teamId }, { getNextPageParam: p => p.nextCursor ?? undefined });
  const managed = trpc.campaigns.managed.useInfiniteQuery({ teamId, accountId: accountId ?? "" }, { enabled: Boolean(accountId && canOrganize), getNextPageParam: p => p.nextCursor ?? undefined });
  const publicRows = approved.data?.pages.flatMap(p => p.items) ?? [];
  const rows = canOrganize && managed.data ? managed.data.pages.flatMap(p => p.items) : publicRows.map(r => ({ ...r, status: "approved" as const }));
  return <Section title={t("campaigns.title")}>
    <Body muted>{t("campaigns.intro")}</Body>
    <Notice tone="amber">{t("campaigns.noPayments")}</Notice>
    {approved.isPending || (canOrganize && managed.isPending) ? <Loading /> : null}
    {approved.error || (canOrganize && managed.error) ? <Notice tone="red">{errorText(approved.error ?? managed.error)}</Notice> : null}
    {rows.map(c => <Card key={c.id} className="gap-3"><View className="gap-1"><Text className="font-display text-[22px] text-ink">{c.title}</Text><Body muted>{t(`campaigns.status.${c.status}`)}</Body></View><Button small variant="secondary" label={t("campaigns.open")} onPress={() => router.push(`/campaigns/${c.id}`)} /></Card>)}
    {!rows.length && !approved.isPending && !approved.error ? <Body muted>{t(canOrganize ? "campaigns.createHint" : "campaigns.empty")}</Body> : null}
    {approved.hasNextPage && !canOrganize ? <Button small label={t("teams.more")} loading={approved.isFetchingNextPage} onPress={() => { void approved.fetchNextPage(); }} /> : null}
    {canOrganize && managed.hasNextPage ? <Button small label={t("teams.more")} loading={managed.isFetchingNextPage} onPress={() => { void managed.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void approved.refetch(); if (canOrganize) void managed.refetch(); }} />
  </Section>;
}

export function CleanupCampaignLink({ cleanupId, canPrepare }: { cleanupId: string; canPrepare: boolean }) {
  const { t, errorText } = useI18n();
  const campaign = trpc.campaigns.approvedForCleanup.useQuery({ cleanupId });
  if (campaign.isPending) return <Loading />;
  if (campaign.error) return <Notice tone="red">{errorText(campaign.error)}</Notice>;
  if (campaign.data) return <Button small variant="secondary" label={t("campaigns.open")} onPress={() => router.push(`/campaigns/${campaign.data!.id}`)} />;
  return canPrepare ? <Button small variant="secondary" label={t("campaigns.prepare")} onPress={() => router.push({ pathname: "/campaigns/new", params: { cleanupId } })} /> : null;
}
