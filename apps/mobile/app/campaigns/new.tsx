import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { CampaignForm, type CampaignContent } from "~/components/campaign-form";
import { Body, Button, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

export default function NewCampaign() {
  const { cleanupId } = useLocalSearchParams<{ cleanupId: string }>();
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const session = authClient.useSession();
  const cleanup = trpc.cleanups.get.useQuery({ id: cleanupId ?? "" }, { enabled: Boolean(cleanupId) });
  const teamId = cleanup.data?.teamId;
  const managed = trpc.campaigns.forCleanup.useQuery({ cleanupId: cleanupId ?? "", accountId: session.data?.user.id ?? "" }, { enabled: Boolean(teamId && session.data) });
  const create = trpc.campaigns.create.useMutation(); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const existing = managed.data;
  async function save(value: CampaignContent) {
    setError(null); setBusy(true);
    try { const result = await create.mutateAsync({ ...value, cleanupId }); await utils.campaigns.invalidate(); router.replace(`/campaigns/${result.id}`); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  if (!cleanupId) return <Screen><Header /><Notice tone="amber">{t("campaigns.teamOnly")}</Notice></Screen>;
  return <Screen><Header /><Title>{t("campaigns.new")}</Title><Body muted>{cleanup.data?.title}</Body><Notice tone="amber">{t("campaigns.noPayments")}</Notice>
    {session.isPending || cleanup.isPending || (Boolean(session.data && teamId) && managed.isPending) ? <Loading /> : !session.data ? <Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /> : cleanup.error || managed.error ? <><Notice tone="red">{errorText(cleanup.error ?? managed.error)}</Notice><Button label={t("common.retry")} onPress={() => { void cleanup.refetch(); if (teamId) void managed.refetch(); }} /></> : !teamId ? <Notice tone="amber">{t("campaigns.teamOnly")}</Notice> : existing ? <Button label={t("campaigns.open")} onPress={() => router.replace(`/campaigns/${existing.id}`)} /> : cleanup.data?.status !== "planned" || new Date(cleanup.data.startsAt).getTime() <= Date.now() ? <Notice tone="amber">{t("campaigns.plannedOnly")}</Notice> : <CampaignForm busy={busy} onSave={save} />}
    {error ? <Notice tone="red">{error}</Notice> : null}
  </Screen>;
}
