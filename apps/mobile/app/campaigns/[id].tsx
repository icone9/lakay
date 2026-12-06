import { CampaignBalance } from "~/components/funds";
import { CampaignClaims } from "~/components/claims";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { CampaignForm, type CampaignContent } from "~/components/campaign-form";
import { campaignMoney } from "~/components/campaigns";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

type Action = "submit" | "withdraw" | "approved" | "rejected";
export default function CampaignDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, errorText } = useI18n();
  const session = authClient.useSession(); const utils = trpc.useUtils();
  const query = trpc.campaigns.get.useQuery({ id, accountId: session.data?.user.id ?? null }, { enabled: !session.isPending });
  const update = trpc.campaigns.update.useMutation(); const submit = trpc.campaigns.submit.useMutation();
  const withdraw = trpc.campaigns.withdraw.useMutation(); const review = trpc.campaigns.review.useMutation();
  const [editing, setEditing] = useState(false); const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState(""); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const c = query.data;
  async function perform(operation: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await operation(); setEditing(false); setAction(null); setNote(""); }
    catch (e) { setError(errorText(e)); }
    finally { await Promise.all([utils.campaigns.invalidate(), utils.claims.invalidate(), utils.funds.invalidate()]); setBusy(false); }
  }
  function save(value: CampaignContent) { return perform(() => update.mutateAsync({ ...value, id, version: c!.version })); }
  function confirm() {
    if (!c || !action) return;
    void perform(() => action === "submit" ? submit.mutateAsync({ id, version: c.version }) : action === "withdraw" ? withdraw.mutateAsync({ id, version: c.version, note }) : review.mutateAsync({ id, version: c.version, decision: action, note }));
  }
  if (session.isPending || query.isPending) return <Loading />;
  if (!c) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const editable = c.canManage && (c.status === "draft" || c.status === "rejected");
  const planned = c.cleanup?.status === "planned" && new Date(c.cleanup.startsAt).getTime() > Date.now();
  const proposed: CampaignContent = { title: c.title, description: c.description, completionCriteria: c.completionCriteria, budget: c.budget.map(i => ({ ...i, recipient: i.recipient ?? "" })) };
  return <Screen><Header /><Body muted>{c.teamName} · {t(`campaigns.status.${c.status}`)}</Body><Title>{c.title}</Title>
    <Notice tone="amber">{t("campaigns.noPayments")}</Notice>
    {error || query.error ? <Notice tone="red">{error ?? errorText(query.error)}</Notice> : null}
    {c.cleanup ? <Button small variant="secondary" label={`${c.cleanup.title} · ${t(`cleanup.status.${c.cleanup.status}`)}`} onPress={() => router.push(`/cleanup/${c.cleanup!.id}`)} /> : null}
    {!planned && c.status !== "approved" ? <Notice tone="amber">{t("campaigns.cleanupChanged")}</Notice> : null}
    {editing ? <CampaignForm key={c.version} initial={proposed} busy={busy} onSave={save} onCancel={() => setEditing(false)} /> : <>
      <Body>{c.description}</Body>
      <View className="rounded-[28px] bg-lime p-5 gap-2"><Body>{t("campaigns.total")}</Body><Text className="font-display text-[36px] text-ink">{campaignMoney(c.expenseMinor + c.compensationMinor)}</Text><Body>{t("campaigns.expense")}: {campaignMoney(c.expenseMinor)}</Body><Body>{t("campaigns.compensation")}: {campaignMoney(c.compensationMinor)}</Body></View>
      <Section title={t("campaigns.budget")}>
        {c.budget.map((i, n) => <View key={n} className="gap-2 border-b border-line py-3"><Text className="text-[13px] font-bold text-muted">{t(`campaigns.${i.category}`)}</Text><View className="flex-row flex-wrap justify-between gap-2"><Text className="text-[17px] font-bold text-ink">{i.label}</Text><Text className="text-[17px] font-bold text-ink">{campaignMoney(i.amountMinor)}</Text></View>{i.recipient ? <Body muted>{t("campaigns.recipient")}: {i.recipient}</Body> : null}</View>)}
      </Section>
      <Section title={t("campaigns.criteria")}><Body>{c.completionCriteria}</Body><Body muted>{t("campaigns.approvalHint")}</Body></Section>
      {c.history.length ? <Section title={t("campaigns.history")}>
        {[...c.history].reverse().map(h => <View key={h.version} className="gap-1 py-2"><Text className="text-[15px] font-bold text-ink">{t(`campaigns.action.${h.action}`)} · {formatWhen(new Date(h.at))}</Text>{h.note ? <Body>{h.note}</Body> : null}</View>)}
      </Section> : null}
      {c.reviewBlocked && c.status === "submitted" ? <Notice tone="amber">{t("errors.campaign_own_review")}</Notice> : null}
      {!action ? <View className="gap-3">
        {editable ? <><Button variant="secondary" label={t("campaigns.edit")} disabled={busy} onPress={() => setEditing(true)} /><Button label={t("campaigns.submit")} disabled={busy || !planned} onPress={() => setAction("submit")} /></> : null}
        {c.canManage && c.status !== "withdrawn" ? <Button variant="ghost" label={t("campaigns.withdraw")} disabled={busy} onPress={() => setAction("withdraw")} /> : null}
        {c.canReview && c.status === "submitted" ? <><Body muted>{t("campaigns.reviewChecklist")}</Body><Button variant="lime" label={t("campaigns.approve")} disabled={busy || !planned} onPress={() => setAction("approved")} /><Button variant="secondary" label={t("campaigns.reject")} disabled={busy} onPress={() => setAction("rejected")} /></> : null}
      </View> : <Card className="gap-3"><Body>{t(action === "submit" ? "campaigns.submitConfirm" : action === "withdraw" ? "campaigns.withdrawConfirm" : "campaigns.reviewConfirm")}</Body>
        {action !== "submit" ? <Field label={t("campaigns.note")} value={note} onChangeText={setNote} maxLength={500} multiline editable={!busy} /> : null}
        <Button label={t(action === "submit" ? "campaigns.submit" : action === "withdraw" ? "campaigns.withdraw" : action === "approved" ? "campaigns.approve" : "campaigns.reject")} loading={busy} disabled={busy || (action !== "submit" && note.trim().length < 5)} onPress={confirm} />
        <Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={() => { setAction(null); setNote(""); }} /></Card>}
    </>}
    {c.status === "approved" ? <CampaignBalance campaignId={id} accountId={session.data?.user.id ?? null} canManage={c.canManage} /> : null}
    <CampaignClaims campaignId={id} accountId={session.data?.user.id ?? null} canManage={c.canManage} approved={c.status === "approved"} budget={c.budget} />
    <Button small variant="ghost" label={t("teams.refresh")} disabled={busy} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
