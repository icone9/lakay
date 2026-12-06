import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { BalanceSummary, ContributionForm } from "~/components/funds";
import { campaignMoney } from "~/components/campaigns";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
export default function FundAccount() {
  const { id } = useLocalSearchParams<{ id: string }>(); const campaignId = id === "operations" ? null : id;
  const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id ?? ""; const utils = trpc.useUtils();
  const query = trpc.funds.account.useQuery({ campaignId, accountId }, { enabled: Boolean(accountId && id) });
  const admin = query.data?.isAdmin ?? false;
  const contributions = trpc.funds.contributions.useInfiniteQuery({ campaignId, accountId }, { enabled: Boolean(accountId && admin), getNextPageParam: p => p.nextCursor ?? undefined });
  const payouts = trpc.funds.payouts.useInfiniteQuery({ campaignId, accountId }, { enabled: Boolean(query.data && campaignId), getNextPageParam: p => p.nextCursor ?? undefined });
  const record = trpc.funds.recordContribution.useMutation(); const reverse = trpc.funds.reverseContribution.useMutation(); const [adding, setAdding] = useState(false); const [reversing, setReversing] = useState<{ id: string; version: number } | null>(null); const [note, setNote] = useState(""); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function perform(fn: () => Promise<unknown>) { setBusy(true); setError(null); try { await fn(); setAdding(false); setReversing(null); setNote(""); } catch (e) { setError(errorText(e)); } finally { await utils.funds.invalidate(); setBusy(false); } }
  if (session.isPending) return <Loading />;
  if (!accountId) return <Screen><Header /><Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /></Screen>;
  if (query.isPending) return <Loading />;
  if (!query.data) return <Screen><Header /><Notice tone="red">{errorText(query.error)}</Notice><Button label={t("common.retry")} onPress={() => { void query.refetch(); }} /></Screen>;
  const name = query.data.title ?? t("funds.operations");
  return <Screen><Header /><Title>{name}</Title><Notice>{t("funds.manualOnly")}</Notice>{!campaignId ? <Body muted>{t("funds.operationsHint")}</Body> : null}<BalanceSummary value={query.data} />
    {error ? <Notice tone="red">{error}</Notice> : null}
    {admin ? <Section title={t("funds.contributions")}>
      {adding ? <ContributionForm campaignId={campaignId} accountName={name} busy={busy} onSave={v => perform(() => record.mutateAsync(v))} onCancel={() => setAdding(false)} /> : <Button small label={t("funds.recordContribution")} onPress={() => setAdding(true)} disabled={busy || (campaignId !== null && query.data.campaignStatus !== "approved")} />}
      {contributions.error ? <Notice tone="red">{errorText(contributions.error)}</Notice> : null}{contributions.isPending ? <Loading /> : null}
      {contributions.data?.pages.flatMap(p => p.items).map(c => <Card key={c.id} className="gap-2"><Text className="font-display text-[24px] text-ink">{campaignMoney(c.amountMinor)}</Text><Body>{c.donorName || t("funds.anonymous")} · {t(`funds.contributionStatus.${c.status}`)}</Body><Body muted>{c.provider} · {c.reference} · {formatWhen(c.receivedAt)}</Body>
        {[...c.history].reverse().map(h => <ViewHistory key={h.version} action={h.action} at={h.at} note={h.note} />)}
        {c.status === "recorded" && !reversing ? <Button small variant="ghost" label={t("funds.reverse")} disabled={busy} onPress={() => { setReversing({ id: c.id, version: c.version }); setNote(""); }} /> : null}
        {reversing?.id === c.id ? <><Notice tone="amber">{t("funds.reverseConfirm")}</Notice><Field style={{ backgroundColor: colors.background }} label={t("funds.correctionNote")} value={note} onChangeText={setNote} maxLength={700} multiline editable={!busy} /><Button label={t("funds.reverse")} loading={busy} disabled={busy || note.trim().length < 10} onPress={() => { void perform(() => reverse.mutateAsync({ ...reversing, note })); }} /><Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={() => setReversing(null)} /></> : null}
      </Card>)}
      {contributions.hasNextPage ? <Button small label={t("teams.more")} loading={contributions.isFetchingNextPage} onPress={() => { void contributions.fetchNextPage(); }} /> : null}
    </Section> : null}
    {campaignId ? <Section title={t("funds.payouts")}>
      {payouts.error ? <Notice tone="red">{errorText(payouts.error)}</Notice> : null}{payouts.isPending ? <Loading /> : null}
      {payouts.data?.pages.flatMap(p => p.items).map(p => <Card key={p.id} className="gap-2"><Text className="text-[18px] font-bold text-ink">{p.recipientName} · {campaignMoney(p.amountMinor)}</Text><Body>{t(`funds.status.${p.status}`)}</Body>{p.canOpen ? <Button small variant="secondary" label={t("funds.openPayout")} onPress={() => router.push(`/payouts/${p.id}`)} /> : null}</Card>)}
      {payouts.hasNextPage ? <Button small label={t("teams.more")} loading={payouts.isFetchingNextPage} onPress={() => { void payouts.fetchNextPage(); }} /> : null}
    </Section> : null}
    <Button small variant="ghost" label={t("teams.refresh")} disabled={busy} onPress={() => { void utils.funds.invalidate(); }} />
  </Screen>;
}
function ViewHistory({ action, at, note }: { action: string; at: number; note: string }) { const { t } = useI18n(); return <Body muted>{t(action === "recorded" ? "funds.action.recorded" : "funds.action.reversed")} · {formatWhen(at)} · {note}</Body>; }
