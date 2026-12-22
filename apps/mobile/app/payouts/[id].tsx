import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ReceiptPreview } from "~/components/claims";
import { campaignMoney } from "~/components/campaigns";
import { initialPaymentDetails, PaymentFields, paymentTimestamp, validPayment } from "~/components/funds";
import { MoncashTransfer } from "~/components/moncash-payout";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { chooseReceipt, uploadPrivateImage } from "~/lib/receipts";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Action = "sent" | "cancelled" | "confirmed" | "disputed" | "note";
export default function PayoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id ?? "";
  const query = trpc.funds.getPayout.useQuery({ id, accountId }, { enabled: Boolean(accountId) }); const utils = trpc.useUtils();
  const sent = trpc.funds.markSent.useMutation(), cancel = trpc.funds.cancelPayout.useMutation(), respond = trpc.funds.respond.useMutation(), addNote = trpc.funds.addNote.useMutation();
  const [action, setAction] = useState<Action | null>(null); const [note, setNote] = useState(""); const [details, setDetails] = useState(initialPaymentDetails); const [reviewing, setReviewing] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const p = query.data;
  async function perform(fn: () => Promise<unknown>) { setBusy(true); setError(null); try { await fn(); setAction(null); setNote(""); setReviewing(false); } catch (e) { setError(errorText(e)); } finally { await utils.funds.invalidate(); setBusy(false); } }
  function begin(next: Action) { setAction(next); setNote(""); setReviewing(false); setError(null); if (next === "sent") setDetails(initialPaymentDetails()); }
  function attach(source: "camera" | "library") { void perform(async () => { const uri = await chooseReceipt(source); if (uri) await uploadPrivateImage(`/api/payment-proofs/${id}`, p!.version, uri); }); }
  function save() {
    if (!p || !action) return;
    void perform(() => action === "sent" ? sent.mutateAsync({ id, version: p.version, method: details.method, provider: details.provider, reference: details.reference, paidAt: paymentTimestamp(details)!, note })
      : action === "cancelled" ? cancel.mutateAsync({ id, version: p.version, note }) : action === "note" ? addNote.mutateAsync({ id, version: p.version, note }) : respond.mutateAsync({ id, version: p.version, decision: action, note }));
  }
  if (session.isPending) return <Loading />;
  if (!accountId) return <Screen><Header /><Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /></Screen>;
  if (query.isPending) return <Loading />;
  if (!p) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const noteRequired = action !== "confirmed" || p.status === "disputed";
  const valid = (!noteRequired || note.trim().length >= 10) && (action !== "sent" || validPayment(details));
  return <Screen><Header /><Body muted>{p.campaignTitle} · {p.lineLabel}</Body><Title>{campaignMoney(p.amountMinor)}</Title><Text className="text-[20px] font-bold text-ink">{p.recipientName}</Text><Body>{t(`funds.status.${p.status}`)}</Body><Notice>{t("funds.manualOnly")}</Notice>
    {error || query.error ? <Notice tone="red">{error ?? errorText(query.error)}</Notice> : null}
    {p.recipientKind === "team" ? <Body muted>{t("funds.teamReceiptHint")}</Body> : null}
    {p.status === "disputed" ? <Notice tone="amber">{t("funds.disputeHint")}</Notice> : null}
    {p.campaignStatus !== "approved" ? <Notice tone="amber">{t("funds.closedCampaign")}</Notice> : null}
    <Button small variant="secondary" label={t("claims.open")} onPress={() => router.push(`/claims/${p.claimId}`)} />
    {p.paidAt ? <Card className="gap-2"><Body>{p.provider} · {p.reference}</Body><Body>{formatWhen(p.paidAt)}</Body></Card> : null}
    <Section title={t("funds.proofs")}><Body muted>{t("funds.proofHint")}</Body>
      {p.proofs.map((f, index) => <ReceiptPreview key={`${accountId}:${f.id}`} id={f.id} index={index} paymentProof />)}
      {p.isAdmin && !p.isRecipient && p.status === "draft" && p.proofs.length < 3 ? <><Button small variant="secondary" label={t("funds.proofCamera")} disabled={busy} onPress={() => attach("camera")} /><Button small variant="secondary" label={t("funds.proofLibrary")} disabled={busy} onPress={() => attach("library")} /></> : null}
    </Section>
    <Section title={t("campaigns.history")}>{[...p.history].reverse().map(h => <Card key={h.version} className="gap-1"><Text className="text-[15px] font-bold text-ink">{t(`funds.action.${h.action}` as Parameters<typeof t>[0])} · {formatWhen(h.at)}</Text>{h.note && h.action !== "proof_added" ? <Body>{h.note}</Body> : null}</Card>)}</Section>
    {!action ? <>
      <MoncashTransfer kind="fund" payoutId={id} canSend={p.isAdmin && !p.isRecipient && p.status === "draft"} recipientWaiting={p.isRecipient && p.status === "draft"} onChanged={() => utils.funds.invalidate()} />
      {p.isAdmin && p.status === "draft" ? <><Button label={t("funds.markSent")} disabled={busy || !p.proofs.length || p.isRecipient} onPress={() => begin("sent")} /><Button variant="secondary" label={t("funds.cancelPayout")} disabled={busy} onPress={() => begin("cancelled")} /></> : null}
      {p.isRecipient && ["sent", "confirmed", "disputed"].includes(p.status) ? <>{p.status !== "confirmed" ? <Button variant="lime" label={t("funds.confirmReceipt")} disabled={busy} onPress={() => begin("confirmed")} /> : null}{p.status !== "disputed" ? <Button variant="secondary" label={t("funds.reportProblem")} disabled={busy} onPress={() => begin("disputed")} /> : null}</> : null}
      {p.isAdmin ? <Button variant="ghost" label={t("funds.addNote")} disabled={busy} onPress={() => begin("note")} /> : null}
    </> : <Card className="gap-4">
      <Body>{t(action === "sent" ? "funds.sentConfirm" : action === "cancelled" ? "funds.cancelConfirm" : action === "confirmed" ? "funds.receivedConfirm" : action === "disputed" ? "funds.disputeHint" : "funds.noteHint", { amount: campaignMoney(p.amountMinor) })}</Body>
      {action === "sent" && !reviewing ? <PaymentFields value={details} onChange={setDetails} busy={busy} inCard /> : action === "sent" ? <><Body>{details.provider} · {details.reference}</Body><Body>{details.date} · {details.time}</Body></> : null}
      <Field style={{ backgroundColor: colors.background }} label={t(noteRequired ? "funds.correctionNote" : "funds.optionalNote")} value={note} onChangeText={setNote} maxLength={700} multiline editable={!busy} />
      {action === "sent" && !reviewing ? <Button label={t("funds.reviewRecord")} disabled={busy || !valid} onPress={() => setReviewing(true)} /> : <Button label={t(action === "sent" ? "funds.confirmSent" : action === "cancelled" ? "funds.cancelPayout" : action === "confirmed" ? "funds.confirmReceipt" : action === "disputed" ? "funds.reportProblem" : "funds.saveNote")} loading={busy} disabled={busy || !valid} onPress={save} />}
      <Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={() => setAction(null)} />
    </Card>}
    <Button small variant="ghost" label={t("teams.refresh")} disabled={busy} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
