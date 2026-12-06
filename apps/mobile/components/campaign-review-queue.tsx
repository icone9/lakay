import { router } from "expo-router";
import { Body, Button, Card, Loading, Notice, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export function CampaignReviewQueue() {
  const { t, errorText } = useI18n();
  const queue = trpc.campaigns.reviewQueue.useInfiniteQuery({}, { getNextPageParam: p => p.nextCursor ?? undefined });
  return <Section title={t("campaigns.reviewTitle")}>
    <Body muted>{t("campaigns.reviewIntro")}</Body>
    {queue.isPending ? <Loading /> : null}
    {queue.error ? <Notice tone="red">{errorText(queue.error)}</Notice> : null}
    {!queue.isPending && !queue.error && !queue.data?.pages.some(p => p.items.length) ? <Body muted>{t("campaigns.reviewEmpty")}</Body> : null}
    {queue.data?.pages.flatMap(p => p.items).map(c => <Card key={c.id} className="gap-3"><Text className="font-display text-[22px] text-ink">{c.title}</Text><Button small variant="secondary" label={t("campaigns.open")} onPress={() => router.push(`/campaigns/${c.id}`)} /></Card>)}
    {queue.hasNextPage ? <Button small label={t("teams.more")} loading={queue.isFetchingNextPage} onPress={() => { void queue.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void queue.refetch(); }} />
  </Section>;
}
