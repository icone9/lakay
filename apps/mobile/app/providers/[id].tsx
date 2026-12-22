import { busiestDepartment } from "@lakay/db/haiti-map";
import { communeBySlug } from "@lakay/db/places";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { HaitiMap } from "~/components/haiti-map";
import { PlanForm, ProviderForm, type PlanDraft } from "~/components/provider-forms";
import { Body, Button, Card, Field, Header, Loading, Notice, Pill, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { providerStrings } from "~/lib/provider-strings";
import { newClientId } from "~/lib/queue-policy";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type PlanEdit = { clientId: string } | (PlanDraft & { id: string; version: number });
export default function ProviderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const session = authClient.useSession();
  if (session.isPending) return <Loading />;
  const accountId = session.data?.user.id ?? null;
  return <Detail key={`${id}:${accountId}`} id={id} accountId={accountId} />;
}
function Detail({ id, accountId }: { id: string; accountId: string | null }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const query = trpc.providers.get.useQuery({ id, accountId });
  const update = trpc.providers.update.useMutation(); const submit = trpc.providers.submit.useMutation();
  const createPlan = trpc.providers.createPlan.useMutation(); const updatePlan = trpc.providers.updatePlan.useMutation();
  const planStatus = trpc.providers.planStatus.useMutation(); const review = trpc.providers.review.useMutation();
  const [editing, setEditing] = useState(false); const [planEdit, setPlanEdit] = useState<PlanEdit | null>(null);
  const [archive, setArchive] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(''); const [decision, setDecision] = useState<'approve' | 'reject' | 'suspend' | 'reopen' | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const busy = update.isPending || submit.isPending || createPlan.isPending || updatePlan.isPending || planStatus.isPending || review.isPending;
  async function perform(action: () => Promise<unknown>) {
    setError(null);
    try { await action(); setEditing(false); setPlanEdit(null); setArchive(null); setDecision(null); setNote(''); }
    catch (e) { setError(errorText(e)); }
    finally { await utils.providers.invalidate(); }
  }
  const d = query.data;
  if (query.isPending) return <Loading />;
  if (!d) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const p = d.private; const editable = d.canManage && p?.status !== 'suspended';
  return <Screen footer={error ? <Notice tone="red">{error}</Notice> : undefined}>
    <Header title={t("providers.title")} /><View className="gap-3"><Title>{d.name}</Title>{p ? <Pill label={t(`providers.status.${p.status}`)} tone={p.status === 'approved' ? 'green' : p.status === 'suspended' ? 'red' : 'amber'} /> : <Pill label={t("providers.status.approved")} tone="green" />}</View>
    <Body>{d.description}</Body><Body muted>{t("providers.reviewHint")}</Body>
    <Section title={t("providers.areas")}><Body muted>{t("providers.areaHint")}</Body>
      <HaitiMap colorOf={(slug) => (d.serviceAreas.some(a => a.communityId === slug) ? colors.lime : undefined)} startIn={busiestDepartment(d.serviceAreas.map(a => a.communityId))} onSelect={(slug) => router.push(`/communities/${slug}`)} />
      {d.serviceAreas.map(a => <View key={a.communityId} className="gap-1"><Text className="text-[17px] font-bold text-ink">{communeBySlug(a.communityId)?.name ?? a.communityId}</Text><Body>{a.details}</Body></View>)}</Section>
    <Section title={t("providers.disposal")}><Body>{d.disposalPolicy}</Body></Section>
    {p ? <Section title={t("providers.privateDetails")}><Body>{t("providers.owner")}: {d.ownerName}</Body><Body>{t("providers.phone")}: {p.contactPhone}</Body><Body muted>{t("providers.privatePhone")}</Body>
      {p.history.at(-1)?.note ? <Notice tone="amber">{p.history.at(-1)!.note}</Notice> : null}
      {editable && !editing ? <Button label={t("providers.edit")} variant="secondary" disabled={busy} onPress={() => { setEditing(true); setError(null); }} /> : null}
      {editable && editing ? <ProviderForm key={p.version} initial={p} busy={busy} onCancel={() => setEditing(false)} onSave={v => perform(() => update.mutateAsync({ ...v, id, version: p.version }))} /> : null}
      {editable && !editing && ['draft', 'rejected'].includes(p.status) ? <Button label={t("providers.submit")} loading={busy} onPress={() => { void perform(() => submit.mutateAsync({ id, version: p.version })); }} /> : null}
    </Section> : null}
    {d.canReview && p ? <Section title={t("providers.adminTitle")}><Notice>{t("providers.reviewChecklist")}</Notice>
      {['submitted', 'approved', 'suspended'].includes(p.status) ? <><Field label={t("providers.reviewNote")} value={note} maxLength={1000} multiline editable={!busy} onChangeText={setNote} />
        {!decision ? <View className="gap-2">{(p.status === 'submitted' ? ['approve', 'reject'] as const : p.status === 'approved' ? ['suspend'] as const : ['reopen'] as const).map(action => <Button key={action} label={t(`providers.${action}`)} variant={action === 'approve' ? 'lime' : 'secondary'} disabled={busy || note.trim().length < 10} onPress={() => setDecision(action)} />)}</View> : <><Notice tone="amber">{t(`providers.${decision}`)} · {t("providers.reviewConfirm")}</Notice><Button label={t("providers.confirm")} loading={busy} disabled={note.trim().length < 10} onPress={() => { void perform(() => review.mutateAsync({ id, version: p.version, action: decision, note })); }} /><Button label={t("providers.cancel")} variant="ghost" disabled={busy} onPress={() => setDecision(null)} /></>}
      </> : null}
    </Section> : null}
    {d.canManage ? <Button label={t("billing.account")} variant="lime" onPress={() => router.push(`/company-account/${id}`)} /> : null}
    {d.canManage ? <Button label={t("households.inbox")} variant="secondary" onPress={() => router.push({ pathname: "/providers/requests", params: { providerId: id } })} /> : null}
    <Section title={t("providers.plans")}><Body muted>{t("providers.planScope")}</Body><Notice>{t("providers.phase")}</Notice>
      {!d.plans.length ? <Body muted>{t("providers.noPlans")}</Body> : null}
      {d.plans.map(plan => <Card key={plan.id} className="gap-3"><View className="gap-2"><Text className="font-display text-[24px] text-ink">{plan.name}</Text>{d.canManage || d.canReview ? <Pill label={t(`providers.planStatus.${plan.status}`)} tone={plan.status === 'published' ? 'green' : 'muted'} /> : null}</View>
        <Text className="font-display text-[26px] text-ink">{t("providers.monthly", { amount: (plan.priceMinor / 100).toLocaleString('fr-HT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</Text>
        <Body>{plan.description}</Body><Body>{plan.weekdays.map(day => providerStrings.day[day]).join(' · ')}</Body><Body>{plan.windowStart}–{plan.windowEnd} · {t("providers.timezone")}</Body><Body>{t("providers.allowance", { n: plan.bagsPerPickup })}</Body>
        <Body>{t("providers.accepted")}: {plan.acceptedWaste}</Body><Body>{t("providers.excluded")}: {plan.excludedWaste}</Body><Body>{t("providers.terms")}: {plan.terms}</Body>
        {!d.canManage && plan.status === "published" && (!p || p.status === "approved") ? <Button label={t("households.request")} variant="lime" onPress={() => router.push({ pathname: "/households/new", params: { providerId: id, planId: plan.id } })} /> : null}
        {d.canManage && plan.status !== 'archived' ? <View className="gap-2">
          {editable ? <Button small variant="secondary" label={t("providers.editPlan")} disabled={busy} onPress={() => { setPlanEdit(plan); setError(null); }} /> : null}
          {plan.status !== 'published' && p?.status === 'approved' ? <Button small label={t("providers.publish")} disabled={busy} onPress={() => { void perform(() => planStatus.mutateAsync({ id: plan.id, version: plan.version, status: 'published' })); }} /> : plan.status === 'published' ? <Button small variant="secondary" label={t("providers.pause")} disabled={busy} onPress={() => { void perform(() => planStatus.mutateAsync({ id: plan.id, version: plan.version, status: 'paused' })); }} /> : null}
          {archive === plan.id ? <><Notice tone="amber">{t("providers.archiveConfirm")}</Notice><Button small label={t("providers.confirm")} disabled={busy} onPress={() => { void perform(() => planStatus.mutateAsync({ id: plan.id, version: plan.version, status: 'archived' })); }} /><Button small label={t("providers.cancel")} variant="ghost" disabled={busy} onPress={() => setArchive(null)} /></> : <Button small label={t("providers.archive")} variant="ghost" disabled={busy} onPress={() => setArchive(plan.id)} />}
        </View> : null}
      </Card>)}
      {editable && !planEdit ? <Button label={t("providers.newPlan")} variant="secondary" disabled={busy} onPress={() => { setPlanEdit({ clientId: newClientId() }); setError(null); }} /> : null}
      {editable && planEdit ? <View className="gap-4"><Text className="font-display text-[24px] text-ink">{t('id' in planEdit ? "providers.editPlan" : "providers.newPlan")}</Text><PlanForm key={'id' in planEdit ? `${planEdit.id}:${planEdit.version}` : planEdit.clientId} initial={'id' in planEdit ? planEdit : undefined} busy={busy} onCancel={() => setPlanEdit(null)} onSave={v => perform(() => 'id' in planEdit ? updatePlan.mutateAsync({ ...v, id: planEdit.id, version: planEdit.version }) : createPlan.mutateAsync({ ...v, providerId: id, clientId: planEdit.clientId }))} /></View> : null}
      {d.canManage && p?.status !== 'approved' ? <Body muted>{t("providers.approvalRequired")}</Body> : null}
    </Section>
    {p ? <Section title={t("providers.history")}><Button small variant="ghost" label={t("providers.history")} onPress={() => setHistoryOpen(!historyOpen)} />{historyOpen ? [...p.history].reverse().map(h => <View key={h.version} className="gap-2"><Body>{t(`providers.action.${h.action as keyof typeof providerStrings.action}`)} · {formatWhen(h.at)}</Body>{h.note ? <Body muted>{h.note}</Body> : null}{h.snapshot ? <Body muted>{h.snapshot.name} · {h.snapshot.serviceAreas.map(a => `${communeBySlug(a.communityId)?.name ?? a.communityId}: ${a.details}`).join('; ')}</Body> : null}</View>) : null}</Section> : null}
    <Button small variant="ghost" label={t("teams.refresh")} loading={query.isRefetching} onPress={() => { void utils.providers.invalidate(); }} />
  </Screen>;
}
