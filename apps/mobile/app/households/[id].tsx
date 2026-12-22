import { haitiDate } from "@lakay/db/recurrence";
import { companyMoney, RequestInvoices } from "~/components/company-billing";
import { PayInvoiceOnline } from "~/components/online-payment";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AgreedPlan, HouseholdCheck, PrivateAddress } from "~/components/household-details";
import { HouseholdGate } from "~/components/household-gate";
import { Body, Button, Card, Chip, Field, Header, Loading, Notice, Pill, Screen, Section, Text, Title } from "~/components/ui";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HouseholdGate returnTo={`/households/${id}`}>{accountId => <Detail key={`${id}:${accountId}`} id={id} accountId={accountId} />}</HouseholdGate>;
}
function Detail({ id, accountId }: { id: string; accountId: string }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils(); const query = trpc.households.get.useQuery({ id, accountId }); const decide = trpc.households.decide.useMutation();
  const billing=trpc.companyBilling.forRequest.useQuery({requestId:id,accountId});
  const [note, setNote] = useState(''), [coverage, setCoverage] = useState(false), [capacity, setCapacity] = useState(false);
  const [action, setAction] = useState<'accept' | 'decline' | 'cancel' | null>(null);
  async function perform() {
    if (!query.data || !action) return;
    try { await decide.mutateAsync({ id, version: query.data.version, action, note, confirmCoverage: coverage, confirmCapacity: capacity }); setAction(null); setNote(''); setCoverage(false); setCapacity(false); }
    catch { /* Show mutation error without losing the decision note. */ }
    finally { await utils.households.invalidate(); }
  }
  if (query.isPending) return <Loading />;
  const d = query.data;
  if (!d) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const paid=billing.data?.activePaid??billing.data?.latestPaid;
  const paidText=paid?(paid.periodStart>haitiDate()?'billing.upcoming':paid.periodEnd<=haitiDate()?'billing.expired':'billing.active'):null;
  const open = d.status === 'requested' || d.status === 'awaiting_payment';
  return <Screen footer={decide.error ? <Notice tone="red">{errorText(decide.error)}</Notice> : undefined}><Header /><Title>{d.providerSnapshot.name}</Title><Pill label={t(paid?"billing.paid":`households.status.${d.status}`)} tone={open ? 'amber' : 'muted'} />
    <Notice tone={d.status === 'awaiting_payment' ? 'amber' : 'blue'}>{paidText?t(paidText):t(d.status === 'requested' ? 'households.requested' : d.status === 'awaiting_payment' ? 'households.pending' : 'households.closed')}</Notice>
    {!d.eligible && open && !paid ? <Notice tone="red">{t("households.unavailable")}</Notice> : null}
    <Body>{t("households.proposedStart")}: {d.startDate}</Body><Section title={t("households.snapshot")}><AgreedPlan plan={d.planSnapshot} /><Body>{d.providerSnapshot.disposalPolicy}</Body></Section><PrivateAddress address={d.addressSnapshot} />
    {d.status === 'awaiting_payment' && !paid ? <Section title={t("households.preview")}><Body muted>{t("households.previewHint")}</Body>{!d.preview.length ? <Body muted>{t("households.noPreview")}</Body> : d.preview.map(w => <View key={w.date} className="rounded-2xl bg-lime-soft px-4 py-3"><Text className="text-[15px] font-bold text-ink">{formatWhen(w.startsAt)} – {new Intl.DateTimeFormat('fr-HT', { timeZone: d.timeZone, hour: '2-digit', minute: '2-digit' }).format(w.endsAt)}</Text><Body muted>{t("providers.timezone")}</Body></View>)}</Section> : null}
    {paid&&billing.data?.providerAvailable===false?<Notice tone="red">{t("billing.providerUnavailable")}</Notice>:null}{(d.isCustomer || d.isProvider) && d.status === "awaiting_payment" && billing.data ? <AutoRenew requestId={id} side={d.isCustomer ? "customer" : "provider"} value={billing.data.autoRenew} onChanged={() => utils.companyBilling.invalidate()} /> : null}{d.isCustomer && d.status === "awaiting_payment" && billing.data ? <Subscription next={billing.data.open} paid={!!paid} onSettled={() => Promise.all([utils.companyBilling.invalidate(), utils.households.invalidate()])} /> : null}<RequestInvoices requestId={id} accountId={accountId}/>{open && (!paid||paidText==='billing.expired') ? <View className="gap-3"><Field label={t("households.note")} value={note} maxLength={500} multiline editable={!decide.isPending} onChangeText={setNote} />
      {d.isProvider && d.status === 'requested' ? <><HouseholdCheck label={t("households.coverage")} disabled={decide.isPending} checked={coverage} onChange={() => { if (!decide.isPending) { setCoverage(!coverage); setAction(null); } }} /><HouseholdCheck label={t("households.capacity")} disabled={decide.isPending} checked={capacity} onChange={() => { if (!decide.isPending) { setCapacity(!capacity); setAction(null); } }} /></> : null}
      {action ? <><Notice tone="amber">{t(`households.${action}`)} · {t("households.decisionConfirm")}</Notice><Button label={t("households.confirm")} loading={decide.isPending} disabled={note.trim().length < 10 || (action === 'accept' && (!coverage || !capacity || !d.eligible))} onPress={() => { void perform(); }} /><Button label={t("households.back")} variant="ghost" disabled={decide.isPending} onPress={() => setAction(null)} /></> : <>
        {d.isProvider && d.status === 'requested' ? <><Button label={t("households.accept")} variant="lime" disabled={decide.isPending || !d.eligible || !coverage || !capacity || note.trim().length < 10} onPress={() => setAction('accept')} /><Button label={t("households.decline")} variant="secondary" disabled={decide.isPending || note.trim().length < 10} onPress={() => setAction('decline')} /></> : null}
        <Button label={t("households.cancel")} variant="ghost" disabled={decide.isPending || note.trim().length < 10} onPress={() => setAction('cancel')} />
      </>}
    </View> : null}
    <Section title={t("households.history")}>{d.history.map(h => <View key={h.version} className="gap-1"><Body>{t(`households.action.${h.action}`)} · {formatWhen(h.at)}</Body>{h.note ? <Body muted>{h.note}</Body> : null}</View>)}</Section>
    <Button label={t("teams.refresh")} variant="ghost" loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}

type OpenInvoice = { id: string; status: "issued" | "company_accepted" | "accepted" | "paid" | "void"; periodStart: string; periodEnd: string; grossMinor: number };
/** The household's side of the subscription: what to do next, and paying it here. */
function Subscription({ next, paid, onSettled }: { next: OpenInvoice | null; paid: boolean; onSettled: () => unknown }) {
  const { t } = useI18n();
  const open = () => { if (next) router.push(`/invoices/${next.id}`); };
  return <Section title={t("billing.subscription")}>
    {next ? <Card className="gap-3">
      <Body muted>{t("billing.nextPayment")} · {t(`billing.status.${next.status}`)}</Body>
      <Text className="font-display text-[28px] text-ink">{companyMoney(next.grossMinor)}</Text>
      <Body>{next.periodStart} → {next.periodEnd}</Body>
      {next.status === "accepted" ? <PayInvoiceOnline invoiceId={next.id} onSettled={onSettled} /> : null}
      <Button small label={t("billing.openInvoice")} variant={next.status === "company_accepted" ? "lime" : "ghost"} onPress={open} />
    </Card> : <Body muted>{paid ? t("billing.nothingDue") : t("billing.waitingInvoice")}</Body>}
  </Section>;
}

type RenewState = { customer: boolean; provider: boolean; pausedReason: "" | "plan_changed" | "provider_unavailable" | "customer_unavailable" | "no_pickups" };
/** Automatic monthly renewal: each side turns on its own consent; both are needed. */
function AutoRenew({ requestId, side, value, onChanged }: { requestId: string; side: "customer" | "provider"; value: RenewState; onChanged: () => unknown }) {
  const { t, errorText } = useI18n();
  const set = trpc.companyBilling.setAutoRenew.useMutation();
  const [agreed, setAgreed] = useState(false), [asking, setAsking] = useState(false);
  const mine = value[side], theirs = side === "customer" ? value.provider : value.customer;
  const state = mine && theirs ? "both" : mine ? (side === "customer" ? "waitingProvider" : "waitingCustomer") : theirs ? "otherWaiting" : "off";
  const change = (on: boolean) => { void set.mutateAsync({ requestId, on, consent: on }).then(() => { setAsking(false); setAgreed(false); return onChanged(); }).catch(() => {}); };
  return <Section title={t("billing.autoRenew")}>
    <Body>{t(`billing.autoRenewState.${state}`)}</Body>
    {value.pausedReason && mine && theirs ? <Notice tone="amber">{t(`billing.autoRenewPaused.${value.pausedReason}`)}</Notice> : null}
    {set.error ? <Notice tone="red">{errorText(set.error)}</Notice> : null}
    {mine ? <Button small label={t("billing.autoRenewTurnOff")} variant="ghost" loading={set.isPending} onPress={() => change(false)} />
      : asking ? <>
        <HouseholdCheck label={t(side === "customer" ? "billing.autoRenewCustomerConsent" : "billing.autoRenewProviderConsent")} checked={agreed} disabled={set.isPending} onChange={() => setAgreed(!agreed)} />
        <Button label={t("billing.autoRenewTurnOn")} variant="lime" loading={set.isPending} disabled={!agreed} onPress={() => change(true)} />
        <Button small label={t("households.back")} variant="ghost" onPress={() => setAsking(false)} />
      </> : <Button label={t("billing.autoRenewTurnOn")} variant="secondary" onPress={() => setAsking(true)} />}
  </Section>;
}
