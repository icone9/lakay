import { Redirect, router } from "expo-router";
import { useState } from "react";
import { ProviderForm, type ProviderDraft } from "~/components/provider-forms";
import { Body, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { trpc } from "~/lib/trpc";
export default function NewProvider() {
  const session = authClient.useSession(); const accountId = session.data?.user.id;
  const me = trpc.me.get.useQuery(undefined, { enabled: Boolean(accountId) });
  if (session.isPending || (accountId && me.isPending)) return <Loading />;
  if (!accountId) return <Redirect href={{ pathname: "/sign-in", params: { returnTo: "/providers/new" } }} />;
  if (me.data?.needsOnboarding) return <Redirect href={{ pathname: "/onboarding", params: { returnTo: "/providers/new" } }} />;
  return <Create key={accountId} />;
}
function Create() {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const [clientId] = useState(newClientId); const create = trpc.providers.create.useMutation();
  async function save(values: ProviderDraft) {
    try { const result = await create.mutateAsync({ ...values, clientId }); await utils.providers.invalidate(); router.replace(`/providers/${result.id}`); }
    catch { /* Keep the draft and show the mutation error. */ }
  }
  return <Screen><Header /><Title>{t("providers.create")}</Title><Body muted>{t("providers.reviewHint")}</Body>
    {create.error ? <Notice tone="red">{errorText(create.error)}</Notice> : null}
    <ProviderForm busy={create.isPending} onSave={save} />
  </Screen>;
}
