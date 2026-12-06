import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ClaimForm, type ClaimContent } from "~/components/claim-form";
import { Body, Button, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
export default function NewClaim() {
  const { campaignId, budgetIndex } = useLocalSearchParams<{ campaignId: string; budgetIndex: string }>(); const index = Number(budgetIndex);
  const { t, errorText } = useI18n(); const session = authClient.useSession(); const accountId = session.data?.user.id;
  const c = trpc.campaigns.get.useQuery({ id: campaignId ?? "", accountId: accountId ?? null }, { enabled: Boolean(campaignId && !session.isPending) });
  const create = trpc.claims.create.useMutation(); const utils = trpc.useUtils(); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function save(v: ClaimContent) {
    setError(null); setBusy(true);
    try { const claim = await create.mutateAsync({ ...v, campaignId, budgetIndex: index }); await utils.claims.invalidate(); router.replace(`/claims/${claim.id}`); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  if (!campaignId || !Number.isInteger(index) || index < 0 || index > 19) return <Screen><Header /><Notice tone="red">{t("errors.claim_budget_invalid")}</Notice></Screen>;
  const line = c.data?.budget[index];
  return <Screen><Header /><Title>{t("claims.prepare")}</Title><Notice tone="amber">{t("claims.noPayout")}</Notice>
    {error ? <Notice tone="red">{error}</Notice> : null}
    {session.isPending || c.isPending ? <Loading /> : !accountId ? <Button label={t("campaigns.signIn")} onPress={() => router.push("/sign-in")} /> : c.error ? <Notice tone="red">{errorText(c.error)}</Notice> : !line || !c.data?.canManage || c.data.status !== "approved" ? <Notice tone="amber">{t("errors.claim_campaign_required")}</Notice> : <><Body>{c.data.title} · {line.label}</Body><ClaimForm campaignId={campaignId} accountId={accountId} ceiling={line.amountMinor} busy={busy} onSave={save} /></>}
  </Screen>;
}
