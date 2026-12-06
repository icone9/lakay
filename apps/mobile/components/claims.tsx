import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { campaignMoney } from "./campaigns";
import { Body, Button, Card, Loading, Notice, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { readPrivateImage } from "~/lib/receipts";
import { trpc } from "~/lib/trpc";

export function CampaignClaims({ campaignId, accountId, canManage, approved, budget }: { campaignId: string; accountId: string | null; canManage: boolean; approved: boolean; budget: { label: string; category: "expense" | "compensation"; amountMinor: number }[] }) {
  const { t, errorText } = useI18n();
  const query = trpc.claims.forCampaign.useQuery({ campaignId, accountId: accountId ?? "" }, { enabled: Boolean(accountId) });
  if (!accountId) return null;
  const claims = query.data ?? [];
  if (!canManage && !claims.length && !query.error && !query.isPending) return null;
  return <Section title={t("claims.title")}>
    <Body muted>{t("claims.intro")}</Body>
    {query.isPending ? <Loading /> : null}
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {claims.map(c => <Card key={c.id} className="gap-2"><Text className="font-display text-[22px] text-ink">{budget[c.budgetIndex]?.label}</Text><Body>{t(`claims.status.${c.status}`)} · {campaignMoney(c.requestedMinor)}</Body>{c.status === "approved" ? <Body>{t("claims.approvedAmount")}: {campaignMoney(c.approvedMinor)}</Body> : null}<Button small variant="secondary" label={t("claims.open")} onPress={() => router.push(`/claims/${c.id}`)} /></Card>)}
    {canManage && approved && !query.isPending && !query.error ? budget.map((line, index) => !claims.some(c => c.budgetIndex === index) ? <View key={index} className="gap-2 py-2"><Text className="text-[16px] font-bold text-ink">{line.label} · {campaignMoney(line.amountMinor)}</Text><Button small variant="secondary" label={t("claims.prepare")} onPress={() => router.push({ pathname: "/claims/new", params: { campaignId, budgetIndex: index } })} /></View> : null) : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
  </Section>;
}

export function ClaimReviewQueue({ accountId }: { accountId: string }) {
  const { t, errorText } = useI18n();
  const queue = trpc.claims.reviewQueue.useInfiniteQuery({ accountId }, { getNextPageParam: p => p.nextCursor ?? undefined, enabled: Boolean(accountId) });
  return <Section title={t("claims.reviewTitle")}><Body muted>{t("claims.reviewIntro")}</Body>
    {queue.isPending ? <Loading /> : null}{queue.error ? <Notice tone="red">{errorText(queue.error)}</Notice> : null}
    {queue.data?.pages.flatMap(p => p.items).map(c => <Card key={c.id} className="gap-3"><Text className="font-display text-[24px] text-ink">{c.lineLabel}</Text><Body muted>{c.campaignTitle}</Body><Body>{campaignMoney(c.requestedMinor)}</Body><Button small label={t("claims.open")} onPress={() => router.push(`/claims/${c.id}`)} /></Card>)}
    {!queue.isPending && !queue.error && !queue.data?.pages.some(p => p.items.length) ? <Body muted>{t("claims.reviewEmpty")}</Body> : null}
    {queue.hasNextPage ? <Button small label={t("teams.more")} loading={queue.isFetchingNextPage} onPress={() => { void queue.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void queue.refetch(); }} />
  </Section>;
}

export function ReceiptPreview({ id, index, paymentProof = false }: { id: string; index: number; paymentProof?: boolean }) {
  const { t, errorText } = useI18n(); const [open, setOpen] = useState(false); const [uri, setUri] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) { setUri(null); return; }
    let cancelled = false; setError(null);
    void readPrivateImage(paymentProof ? `/api/payment-proofs/file/${id}` : `/api/receipts/${id}`).then(value => { if (!cancelled) setUri(value); }).catch(e => { if (!cancelled) setError(errorText(e)); });
    return () => { cancelled = true; };
  }, [id, open, errorText, paymentProof]);
  return <View className="gap-3"><Button small variant="secondary" label={t(paymentProof ? (open ? "funds.closeProof" : "funds.viewProof") : (open ? "claims.closeReceipt" : "claims.viewReceipt"), { n: index + 1 })} onPress={() => setOpen(!open)} />
    {open && !uri && !error ? <Loading /> : null}{open && error ? <Notice tone="red">{error}</Notice> : null}
    {open && uri ? <Image source={{ uri }} style={{ width: "100%", height: 420, borderRadius: 16 }} contentFit="contain" cachePolicy="none" accessibilityLabel={t(paymentProof ? "funds.proofImage" : "claims.receiptImage", { n: index + 1 })} /> : null}
  </View>;
}
