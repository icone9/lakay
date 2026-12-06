import { ClaimPayouts } from "~/components/funds";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ClaimForm, parseClaimAmount, type ClaimContent } from "~/components/claim-form";
import { ReceiptPreview } from "~/components/claims";
import { campaignMoney } from "~/components/campaigns";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { resolveMediaUrl } from "~/lib/config";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { chooseReceipt, uploadReceipt } from "~/lib/receipts";
import { trpc } from "~/lib/trpc";

type Action = "submit" | "approved" | "rejected";
export default function ClaimDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id;
  const query = trpc.claims.get.useQuery({ id, accountId: accountId ?? "" }, { enabled: Boolean(accountId) }); const utils = trpc.useUtils();
  const update = trpc.claims.update.useMutation(); const submit = trpc.claims.submit.useMutation(); const review = trpc.claims.review.useMutation();
  const [editing, setEditing] = useState(false); const [action, setAction] = useState<Action | null>(null); const [note, setNote] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({}); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const c = query.data;
  async function perform(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); setEditing(false); setAction(null); setNote(""); }
    catch (e) { setError(errorText(e)); }
    finally { await Promise.all([utils.claims.invalidate(), utils.funds.invalidate()]); setBusy(false); }
  }
  function save(v: ClaimContent) { return perform(() => update.mutateAsync({ ...v, id, version: c!.version })); }
  function attach(source: "camera" | "library") {
    void perform(async () => { const uri = await chooseReceipt(source); if (uri) await uploadReceipt(id, c!.version, uri); });
  }
  function beginReview(decision: "approved" | "rejected") {
    setAmounts(Object.fromEntries(c!.allocations.map(a => [a.userId, (a.amountMinor / 100).toFixed(2)]))); setAction(decision); setNote("");
  }
  const approvedAmounts = c?.allocations.map(a => ({ userId: a.userId, amountMinor: parseClaimAmount(amounts[a.userId] ?? "") })) ?? [];
  const approvalValid = approvedAmounts.every(a => Number.isInteger(a.amountMinor) && a.amountMinor >= 0 && a.amountMinor <= c!.allocations.find(r => r.userId === a.userId)!.amountMinor) && approvedAmounts.some(a => a.amountMinor > 0);
  function confirm() {
    if (!c || !action) return;
    void perform(() => action === "submit" ? submit.mutateAsync({ id, version: c.version }) : review.mutateAsync({ id, version: c.version, decision: action, note, ...(action === "approved" ? { amounts: approvedAmounts } : {}) }));
  }
  if (session.isPending) return <Loading />;
  if (!accountId) return <Screen><Header /><Notice>{t("claims.private")}</Notice><Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /></Screen>;
  if (query.isPending) return <Loading />;
  if (!c) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const editable = c.canManage && ["draft", "rejected"].includes(c.status) && c.campaignStatus === "approved";
  return <Screen><Header /><Body muted>{c.campaignTitle} · {t(`claims.status.${c.status}`)}</Body><Title>{c.line.label}</Title><Notice tone="amber">{t("claims.noPayout")}</Notice>
    {error || query.error ? <Notice tone="red">{error ?? errorText(query.error)}</Notice> : null}
    <Button small variant="secondary" label={t("campaigns.open")} onPress={() => router.push(`/campaigns/${c.campaignId}`)} />
    {editing ? <ClaimForm key={c.version} campaignId={c.campaignId} accountId={accountId} ceiling={c.line.amountMinor} initial={{ description: c.description, allocations: c.allocations }} initialNames={c.recipientNames} busy={busy} onSave={save} onCancel={() => setEditing(false)} /> : <>
      <Body>{c.description}</Body>
      <View className="rounded-[28px] bg-lime p-5 gap-2"><Body>{t("claims.requested")}</Body><Text className="font-display text-[34px] text-ink">{campaignMoney(c.requestedMinor)}</Text><Body>{t("claims.ceiling", { amount: campaignMoney(c.line.amountMinor) })}</Body>{c.status === "approved" ? <Text className="text-[20px] font-bold text-ink">{t("claims.approvedAmount")}: {campaignMoney(c.approvedMinor)}</Text> : null}</View>
      <Section title={t("claims.recipients")}>{c.allocations.map(a => <View key={a.userId} className="gap-1 py-2"><Text className="text-[17px] font-bold text-ink">{c.recipientNames[a.userId]} · {t(`claims.kind.${a.kind}`)}</Text><Body>{t("claims.requested")}: {campaignMoney(a.amountMinor)}</Body>{c.status === "approved" ? <Body>{t("claims.approvedAmount")}: {campaignMoney(c.approvedAllocations.find(r => r.userId === a.userId)?.amountMinor ?? 0)}</Body> : null}</View>)}<Body muted>{t("claims.teamPaymentHint")}</Body></Section>
      <Section title={t("claims.evidence")}>
        {c.cleanup ? <><Button small variant="secondary" label={`${c.cleanup.title} · ${t(`cleanup.status.${c.cleanup.status}`)}`} onPress={() => router.push(`/cleanup/${c.cleanup!.id}`)} /><View className="flex-row gap-2">{[c.cleanup.beforeUrl, c.cleanup.afterUrl].map((url, i) => url ? <View key={i} className="flex-1 gap-1"><Text className="text-[14px] font-bold text-ink">{t(i ? "cleanup.after" : "cleanup.before")}</Text><Image source={{ uri: resolveMediaUrl(url) }} style={{ height: 180, borderRadius: 16 }} contentFit="cover" /></View> : null)}</View>{c.cleanup.disposal ? <Body>{t("claims.disposal")}: {t(c.cleanup.disposal === "site" ? "claims.siteDisposal" : c.cleanup.disposal === "truck" ? "disposal.wentTruck" : "disposal.wentWaiting")}</Body> : null}</> : null}
        {!c.evidenceReady ? <Notice tone="amber">{t("errors.claim_evidence_required")}</Notice> : null}
      </Section>
      <Section title={t("claims.receipts")}><Body muted>{t("claims.receiptHint")}</Body>
        {c.receipts.map((r, i) => <ReceiptPreview key={`${accountId}:${r.id}`} id={r.id} index={i} />)}
        {!c.receipts.length ? <Body muted>{t("claims.noReceipts")}</Body> : null}
        {editable && c.receipts.length < 5 ? <View className="gap-2"><Button small variant="secondary" label={t("claims.receiptCamera")} disabled={busy} onPress={() => attach("camera")} /><Button small variant="secondary" label={t("claims.receiptLibrary")} disabled={busy} onPress={() => attach("library")} /></View> : null}
      </Section>
      <Section title={t("campaigns.history")}>{[...c.history].reverse().map(h => <View key={h.version} className="gap-1 py-2"><Text className="text-[15px] font-bold text-ink">{t(`claims.action.${h.action}`)} · {formatWhen(new Date(h.at))}</Text>{h.note && h.action !== "receipt_added" ? <Body>{h.note}</Body> : null}{h.allocations ? <Body muted>{t("claims.requested")}: {campaignMoney(h.allocations.reduce((n, a) => n + a.amountMinor, 0))}</Body> : null}</View>)}</Section>
      {c.reviewBlocked && c.status === "submitted" ? <Notice tone="amber">{t("errors.claim_own_review")}</Notice> : null}
      {!action ? <View className="gap-3">
        {editable ? <><Button variant="secondary" label={t("claims.edit")} disabled={busy} onPress={() => setEditing(true)} /><Button label={t("claims.submit")} disabled={busy || !c.evidenceReady || (c.line.category === "expense" && !c.receipts.length)} onPress={() => setAction("submit")} /></> : null}
        {c.canReview && c.status === "submitted" ? <><Body muted>{t("claims.reviewChecklist")}</Body><Button variant="lime" label={t("claims.approve")} disabled={busy || !c.evidenceReady} onPress={() => beginReview("approved")} /><Button variant="secondary" label={t("claims.reject")} disabled={busy} onPress={() => beginReview("rejected")} /></> : null}
      </View> : <Card className="gap-3"><Body>{t(action === "submit" ? "claims.submitConfirm" : "claims.reviewConfirm")}</Body>
        {action === "approved" ? <>{c.allocations.map(a => <Field key={a.userId} label={`${c.recipientNames[a.userId]} · ${t("claims.approvedAmount")}`} value={amounts[a.userId] ?? ""} maxLength={10} keyboardType="decimal-pad" editable={!busy} onChangeText={value => setAmounts({ ...amounts, [a.userId]: value })} />)}<Body muted>{t("claims.reduceHint")}</Body></> : null}
        {action !== "submit" ? <Field label={t("claims.reviewNote")} value={note} maxLength={700} multiline editable={!busy} onChangeText={setNote} /> : null}
        <Button label={t(action === "submit" ? "claims.submit" : action === "approved" ? "claims.approve" : "claims.reject")} loading={busy} disabled={busy || (action !== "submit" && note.trim().length < 10) || (action === "approved" && !approvalValid)} onPress={confirm} />
        <Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={() => setAction(null)} /></Card>}
    </>}
    <ClaimPayouts claimId={id} accountId={accountId} names={c.recipientNames} />
    <Button small variant="ghost" label={t("teams.refresh")} disabled={busy} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
