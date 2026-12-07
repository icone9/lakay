import { ClaimReviewQueue } from "~/components/claims";
import { authClient } from "~/lib/auth";
import { CampaignReviewQueue } from "~/components/campaign-review-queue";
import { Image } from "expo-image";
import { router } from "expo-router";
import { RefreshControl, View } from "react-native";
import { AdminGate } from "~/components/admin-gate";
import { Body, Button, Card, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

export default function AdminReviewQueue() { return <AdminGate><ReviewQueue /></AdminGate>; }

function ReviewQueue() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const accountId = authClient.useSession().data?.user.id ?? "";
  const queue = trpc.cleanups.reviewQueue.useInfiniteQuery({}, { getNextPageParam: (page) => page.nextCursor ?? undefined });
  const items = queue.data?.pages.flatMap((page) => page.items) ?? [];
  return <Screen refreshControl={<RefreshControl refreshing={queue.isRefetching} onRefresh={async () => { await Promise.all([queue.refetch(), utils.campaigns.reviewQueue.invalidate(), utils.claims.reviewQueue.invalidate()]); }} tintColor={colors.ink} />}>
    <Header /><Title>{t("campaigns.adminTitle")}</Title>
    <Button label={t("funds.adminTitle")} variant="secondary" onPress={() => router.push("/admin/funds")} />
    <Button label={t("providers.adminTitle")} variant="secondary" onPress={() => router.push("/admin/providers")} />
    <Button label={t("billing.admin")} variant="secondary" onPress={() => router.push("/admin/company-billing")} />
    <ClaimReviewQueue accountId={accountId} />
    <CampaignReviewQueue />
    <Section title={t("admin.title")}><Body muted>{t("admin.intro")}</Body>
    {queue.isPending ? <Loading /> : null}
    {queue.error ? <><Notice tone="red">{errorText(queue.error)}</Notice><Button label={t("common.retry")} onPress={() => { void queue.refetch(); }} /></> : null}
    {!queue.isPending && !queue.error && !items.length ? <Notice tone="green">{t("admin.empty")}</Notice> : null}
    {items.map((item) => <Card key={item.id} className="gap-3">
      <View className="flex-row gap-2">
        {[item.beforeUrl, item.afterUrl].map((url, index) => url ? <Image key={index} source={{ uri: resolveMediaUrl(url) }} style={{ flex: 1, height: 130, borderRadius: 16 }} contentFit="cover" /> : <View key={index} className="h-32 flex-1 rounded-2xl bg-surface" />)}
      </View>
      <Text className="font-display text-[24px] text-ink">{item.title}</Text>
      <Body muted>{item.organizerName} · {item.bagsCollected ?? 0} {t("gallery.bags")}</Body>
      {item.submittedAt ? <Body muted>{t("admin.submitted", { when: formatWhen(item.submittedAt) })}</Body> : null}
      <Button label={t("admin.review")} variant="secondary" onPress={() => router.push(`/admin/review/${item.id}`)} />
    </Card>)}
    {queue.hasNextPage ? <Button label={t("admin.more")} loading={queue.isFetchingNextPage} onPress={() => { void queue.fetchNextPage(); }} /> : null}
    </Section>
  </Screen>;
}
