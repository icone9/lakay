import { haitiDate, validDate } from "@lakay/db/recurrence";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AgreedPlan, HouseholdCheck, PrivateAddress } from "~/components/household-details";
import { HouseholdGate } from "~/components/household-gate";
import { Body, Button, Chip, Field, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { trpc } from "~/lib/trpc";
import type { CollectionPlanSnapshot, HouseholdAddressDetails, ProviderArea } from "@lakay/db";
type Address = HouseholdAddressDetails & { id: string; version: number; status: string };
export default function NewRequest() {
  const { providerId, planId } = useLocalSearchParams<{ providerId?: string; planId?: string }>();
  if (!providerId || !planId || !/^[\w-]{1,64}$/.test(providerId) || !/^[\w-]{1,64}$/.test(planId)) return <Redirect href="/providers" />;
  return <HouseholdGate returnTo={`/providers/${providerId}`}>{accountId => <Prepare key={`${accountId}:${planId}`} accountId={accountId} providerId={providerId} planId={planId} />}</HouseholdGate>;
}
function Prepare({ accountId, providerId, planId }: { accountId: string; providerId: string; planId: string }) {
  const { t, errorText } = useI18n(); const provider = trpc.providers.get.useQuery({ id: providerId, accountId });
  const addresses = trpc.households.addresses.useQuery({ accountId }); const me = trpc.me.get.useQuery();
  if (me.data?.needsOnboarding) return <Redirect href={{ pathname: '/onboarding', params: { returnTo: `/providers/${providerId}` } }} />;
  if (provider.isPending || addresses.isPending || me.isPending) return <Loading />;
  const d = provider.data; const plan = d?.plans.find(p => p.id === planId && p.status === 'published');
  if (provider.error || addresses.error || me.error || !d || !plan || d.canManage || (d.private && d.private.status !== 'approved')) return <Screen><Header /><Notice tone="red">{provider.error || addresses.error || me.error ? errorText(provider.error ?? addresses.error ?? me.error) : t("errors.household_offer_changed")}</Notice><Button label={t("common.retry")} onPress={() => { void provider.refetch(); void addresses.refetch(); void me.refetch(); }} /><Button label={t("providers.discover")} variant="secondary" onPress={() => router.replace('/providers')} /></Screen>;
  const rows = addresses.data ?? [];
  return <Form key={`${d.version}:${plan.version}:${rows.map(a => `${a.id}:${a.version}`).join(',')}`} accountId={accountId} providerId={providerId} providerName={d.name} providerVersion={d.version} plan={{ ...plan, billingPeriod: plan.billingPeriod }} planId={planId} addresses={rows} areas={d.serviceAreas} />;
}
function Form({ accountId, providerId, providerName, providerVersion, plan, planId, addresses, areas }: { accountId: string; providerId: string; providerName: string; providerVersion: number; plan: CollectionPlanSnapshot; planId: string; addresses: Address[]; areas: ProviderArea[] }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils(); const request = trpc.households.request.useMutation();
  const [selected, setSelected] = useState<string | null>(null), [startDate, setStartDate] = useState(haitiDate()); const [consent, setConsent] = useState(false), [confirm, setConfirm] = useState(false); const [clientId] = useState(newClientId);
  const rows = addresses.filter(a => a.status === 'active' && areas.some(area => area.communityId === a.communityId));
  const chosen = rows.find(a => a.id === selected); const maxDate = new Date(Date.parse(`${haitiDate()}T12:00:00Z`) + 180 * 86400000).toISOString().slice(0,10);
  const valid = chosen && consent && validDate(startDate) && startDate >= haitiDate() && startDate <= maxDate;
  async function send() {
    if (!valid || !chosen) return;
    try { const r = await request.mutateAsync({ planId, planVersion: plan.version, providerVersion, addressId: chosen.id, addressVersion: chosen.version, clientId, startDate, consent: true }); await utils.households.invalidate(); router.replace(`/households/${r.id}`); }
    catch { /* Preserve the draft and display the request error. */ }
  }
  return <Screen footer={request.error ? <Notice tone="red">{errorText(request.error)}</Notice> : undefined}><Header /><Title>{t("households.request")}</Title><Body>{providerName}</Body><AgreedPlan plan={plan} />
    <Body>{t("households.chooseAddress")}</Body><View className="gap-2">{rows.map(a => <HouseholdCheck radio disabled={request.isPending} key={a.id} label={`${a.label} · ${a.street}`} checked={a.id === selected} onChange={() => { if (!request.isPending) { setSelected(a.id); setConsent(false); setConfirm(false); } }} />)}</View>
    {!rows.length ? <Notice tone="amber">{t("households.noCoveredAddress")}</Notice> : null}
    <Button label={t("households.addresses")} variant="secondary" disabled={request.isPending} onPress={() => router.push('/households/addresses')} />
    {chosen ? <><PrivateAddress address={chosen} /><Body>{areas.find(a => a.communityId === chosen.communityId)?.details}</Body></> : null}
    <Field label={t("households.start")} value={startDate} maxLength={10} editable={!request.isPending} onChangeText={v => { setStartDate(v); setConfirm(false); setConsent(false); }} /><Body muted>{t("households.startHint")}</Body><Notice>{t("households.private")}</Notice>
    <HouseholdCheck label={t("households.consent")} disabled={request.isPending} checked={consent} onChange={() => { if (!request.isPending) { setConsent(!consent); setConfirm(false); } }} />
    {confirm ? <><Notice tone="amber">{t("households.requestConfirm")}</Notice><Button label={t("households.confirm")} loading={request.isPending} disabled={!valid} onPress={() => { void send(); }} /><Button label={t("households.back")} variant="ghost" disabled={request.isPending} onPress={() => setConfirm(false)} /></> : <Button label={t("households.send")} variant="lime" disabled={!valid} onPress={() => setConfirm(true)} />}
  </Screen>;
}
