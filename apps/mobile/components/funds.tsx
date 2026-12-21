import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { haitiDate, haitiInstant, validDate } from "@lakay/db/recurrence";
import { campaignMoney } from "./campaigns";
import { parseClaimAmount } from "./claim-form";
import { Body, Button, Card, Chip, Field, Loading, Notice, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
import { GiveOnline } from "~/components/online-payment";

export type PaymentDetails = { method: "cash" | "bank" | "mobile_money" | "other"; provider: string; reference: string; date: string; time: string };
export function initialPaymentDetails(): PaymentDetails {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Port-au-Prince", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  return { method: "cash", provider: "", reference: "", date: haitiDate(), time };
}
export function paymentTimestamp(details: PaymentDetails): number | null {
  if (!validDate(details.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(details.time)) return null;
  return haitiInstant(details.date, details.time);
}
export function validPayment(details: PaymentDetails) {
  const at = paymentTimestamp(details);
  return details.provider.trim().length >= 2 && details.reference.trim().length >= 3 && at !== null && at <= Date.now() && at >= Date.UTC(2020, 0, 1);
}
export function PaymentFields({ value, onChange, busy, inCard = false }: { value: PaymentDetails; onChange: (v: PaymentDetails) => void; busy: boolean; inCard?: boolean }) {
  const { t } = useI18n();
  return <View className="gap-4"><View className="flex-row flex-wrap gap-2">{(["cash", "bank", "mobile_money", "other"] as const).map(method => <Chip key={method} label={t(`funds.method.${method}`)} selected={value.method === method} onPress={() => { if (!busy) onChange({ ...value, method }); }} />)}</View>
    <Field style={inCard ? { backgroundColor: colors.background } : undefined} label={t("funds.provider")} value={value.provider} onChangeText={provider => onChange({ ...value, provider })} maxLength={60} editable={!busy} />
    <Field style={inCard ? { backgroundColor: colors.background } : undefined} label={t("funds.reference")} value={value.reference} onChangeText={reference => onChange({ ...value, reference })} maxLength={120} editable={!busy} />
    <Field style={inCard ? { backgroundColor: colors.background } : undefined} label={t("funds.date")} value={value.date} onChangeText={date => onChange({ ...value, date })} maxLength={10} editable={!busy} autoCapitalize="none" />
    <Field style={inCard ? { backgroundColor: colors.background } : undefined} label={t("funds.time")} value={value.time} onChangeText={time => onChange({ ...value, time })} maxLength={5} editable={!busy} keyboardType="numbers-and-punctuation" />
    <Body muted>{t("funds.referenceHint")}</Body>
  </View>;
}
export function BalanceSummary({ value }: { value: { receivedMinor: number; paidMinor: number; reservedMinor: number; availableMinor: number; confirmedMinor: number; disputedMinor: number } }) {
  const { t } = useI18n();
  return <View className="gap-3"><View className="rounded-[28px] bg-lime p-5 gap-2"><Body>{t("funds.available")}</Body><Text className="font-display text-[34px] text-ink">{campaignMoney(value.availableMinor)}</Text></View>
    <View className="gap-2"><Body>{t("funds.received")}: {campaignMoney(value.receivedMinor)}</Body><Body>{t("funds.reserved")}: {campaignMoney(value.reservedMinor)}</Body><Body>{t("funds.paid")}: {campaignMoney(value.paidMinor)}</Body><Body muted>{t("funds.confirmedTotal")}: {campaignMoney(value.confirmedMinor)}</Body>{value.disputedMinor ? <Notice tone="amber">{t("funds.disputedTotal")}: {campaignMoney(value.disputedMinor)}</Notice> : null}</View>
    <Body muted>{t("funds.balanceHint")}</Body>
  </View>;
}
export function CampaignBalance({ campaignId, accountId, canManage }: { campaignId: string; accountId: string | null; canManage: boolean }) {
  const { t, errorText } = useI18n(); const query = trpc.funds.publicBalance.useQuery({ campaignId });
  const me = trpc.me.get.useQuery(undefined, { enabled: Boolean(accountId) });
  return <Section title={t("funds.campaignTitle")}>
    {query.isPending ? <Loading /> : null}{query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.data ? <BalanceSummary value={query.data} /> : null}
    {query.data ? <View className="gap-3"><Text className="font-display text-[22px] text-ink">{t("funds.give")}</Text><Body muted>{t("funds.giveHint")}</Body><GiveOnline campaignId={campaignId} signedIn={Boolean(accountId)} returnTo={`/campaigns/${campaignId}`} onSettled={() => query.refetch()} /></View> : null}
    {accountId && (canManage || me.data?.role === "admin") ? <Button small variant="secondary" label={t("funds.openAccount")} onPress={() => router.push(`/funds/${campaignId}`)} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
  </Section>;
}
export function ContributionForm({ campaignId, accountName, busy, onSave, onCancel }: { campaignId: string | null; accountName: string; busy: boolean; onSave: (v: { campaignId: string | null; clientId: string; amountMinor: number; donorName: string; method: PaymentDetails["method"]; provider: string; reference: string; receivedAt: number; note: string }) => Promise<void>; onCancel: () => void }) {
  const { t } = useI18n(); const [details, setDetails] = useState(initialPaymentDetails); const [amount, setAmount] = useState(""); const [donor, setDonor] = useState(""); const [note, setNote] = useState(""); const [clientId] = useState(newClientId); const [review, setReview] = useState(false);
  const minor = parseClaimAmount(amount); const valid = Number.isInteger(minor) && minor > 0 && minor <= 100_000_000 && validPayment(details) && note.trim().length >= 5;
  return <View className="gap-4"><Text className="font-display text-[24px] text-ink">{t("funds.recordContribution")}</Text><Notice>{t("funds.destination", { name: accountName })}</Notice>
    {review ? <><Text className="font-display text-[30px] text-ink">{campaignMoney(minor)}</Text><Body>{donor || t("funds.anonymous")}</Body><Body>{details.provider} · {details.reference}</Body><Body>{details.date} · {details.time}</Body><Body>{note}</Body><Notice tone="amber">{t("funds.contributionConfirm")}</Notice>
      <Button label={t("funds.confirmRecord")} loading={busy} disabled={!valid || busy} onPress={() => { void onSave({ campaignId, clientId, amountMinor: minor, donorName: donor.trim(), method: details.method, provider: details.provider.trim(), reference: details.reference.trim(), receivedAt: paymentTimestamp(details)!, note: note.trim() }); }} />
      <Button variant="secondary" label={t("funds.edit")} disabled={busy} onPress={() => setReview(false)} />
    </> : <><Field label={t("campaigns.amount")} value={amount} keyboardType="decimal-pad" maxLength={10} onChangeText={setAmount} editable={!busy} /><Body muted>{t("funds.contributionLimit")}</Body><Field label={t("funds.donor")} value={donor} maxLength={80} onChangeText={setDonor} editable={!busy} />
      <PaymentFields value={details} onChange={setDetails} busy={busy} /><Field label={t("funds.note")} value={note} maxLength={700} multiline onChangeText={setNote} editable={!busy} />
      <Button label={t("funds.reviewRecord")} disabled={!valid || busy} onPress={() => setReview(true)} /></>}
    <Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={onCancel} />
  </View>;
}
export function ClaimPayouts({ claimId, accountId, names }: { claimId: string; accountId: string; names: Record<string, string> }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const query = trpc.funds.forClaim.useInfiniteQuery({ claimId, accountId }, { getNextPageParam: p => p.nextCursor ?? undefined });
  const reserve = trpc.funds.reservePayout.useMutation(); const [entry, setEntry] = useState<{ userId: string; clientId: string } | null>(null); const [amount, setAmount] = useState(""); const [note, setNote] = useState(""); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const data = query.data?.pages[0]; const minor = parseClaimAmount(amount); const allocation = data?.allocations.find(a => a.userId === entry?.userId);
  async function save() {
    if (!entry) return; setBusy(true); setError(null);
    try { const p = await reserve.mutateAsync({ claimId, recipientId: entry.userId, amountMinor: minor, clientId: entry.clientId, note }); await utils.funds.invalidate(); setEntry(null); router.push(`/payouts/${p.id}`); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  if (query.isPending) return <Loading />;
  if (query.error) return <Notice tone="red">{errorText(query.error)}</Notice>;
  if (!data?.allocations.length) return null;
  return <Section title={t("funds.payouts")}><Notice>{t("funds.manualOnly")}</Notice>
    {error ? <Notice tone="red">{error}</Notice> : null}
    {data.allocations.map(a => <View key={a.userId} className="gap-2 py-2"><Text className="text-[17px] font-bold text-ink">{names[a.userId]}</Text><Body>{t("funds.remaining")}: {campaignMoney(a.remainingMinor)}</Body>{data.isAdmin && a.remainingMinor > 0 && a.userId === accountId ? <Body muted>{t("errors.fund_self_payout")}</Body> : null}{data.isAdmin && a.remainingMinor > 0 && a.userId !== accountId && !entry ? <Button small variant="secondary" label={t("funds.preparePayout")} onPress={() => { setEntry({ userId: a.userId, clientId: newClientId() }); setAmount(""); setNote(""); setError(null); }} /> : null}</View>)}
    {entry ? <Card className="gap-3"><Body>{t("funds.toRecipient", { name: names[entry.userId] ?? "" })}</Body><Body>{t("funds.available")}: {campaignMoney(data.balance.availableMinor)}</Body>
      <Field style={{ backgroundColor: colors.background }} label={t("campaigns.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={10} editable={!busy} /><Field style={{ backgroundColor: colors.background }} label={t("funds.note")} value={note} onChangeText={setNote} maxLength={700} multiline editable={!busy} /><Notice tone="amber">{t("funds.reserveConfirm")}</Notice>
      <Button label={t("funds.reserve")} loading={busy} disabled={busy || !Number.isInteger(minor) || minor <= 0 || minor > Math.min(allocation?.remainingMinor ?? 0, data.balance.availableMinor) || note.trim().length < 5} onPress={() => { void save(); }} /><Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={() => setEntry(null)} /></Card> : null}
    {query.data?.pages.flatMap(p => p.payouts).map(p => <Card key={p.id} className="gap-2"><Text className="text-[17px] font-bold text-ink">{names[p.recipientId]} · {campaignMoney(p.amountMinor)}</Text><Body>{t(`funds.status.${p.status}`)}</Body>{p.canOpen ? <Button small variant="secondary" label={t("funds.openPayout")} onPress={() => router.push(`/payouts/${p.id}`)} /> : null}</Card>)}
    {query.hasNextPage ? <Button small label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void query.refetch(); }} />
  </Section>;
}
