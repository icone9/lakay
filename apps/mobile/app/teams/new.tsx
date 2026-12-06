import { communeBySlug, searchCommunes } from "@lakay/db/places";
import { Redirect, router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Body, Button, Chip, Field, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { trpc } from "~/lib/trpc";

export default function NewTeam() {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id;
  const me = trpc.me.get.useQuery(undefined, { enabled: Boolean(accountId) });
  const [name, setName] = useState(""); const [description, setDescription] = useState("");
  const [communityId, setCommunityId] = useState<string | null>(null); const [search, setSearch] = useState("");
  const [clientId] = useState(newClientId);
  const create = trpc.teams.create.useMutation(); const utils = trpc.useUtils();
  const chosen = communeBySlug(communityId ?? me.data?.communityId);
  async function submit() {
    if (!chosen) return;
    try {
      const team = await create.mutateAsync({ name, description, communityId: chosen.slug, clientId });
      void utils.teams.invalidate(); router.replace(`/teams/${team.id}`);
    } catch { /* Mutation error is displayed below. */ }
  }
  if (session.isPending || (accountId && me.isPending)) return <Loading />;
  if (!accountId) return <Redirect href={{ pathname: "/sign-in", params: { returnTo: "/teams/new" } }} />;
  if (me.data?.needsOnboarding) return <Redirect href={{ pathname: "/onboarding", params: { returnTo: "/teams/new" } }} />;
  return <Screen footer={<><Notice>{t("teams.public")}</Notice>{create.error || me.error ? <Notice tone="red">{errorText(create.error ?? me.error)}</Notice> : null}
    <Button label={t("teams.create")} variant="lime" loading={create.isPending} disabled={!chosen || name.trim().length < 3 || !me.data} onPress={submit} /></>}>
    <Header /><Title>{t("teams.create")}</Title><Body muted>{t("teams.intro")}</Body>
    <Field label={t("teams.name")} placeholder={t("teams.nameHint")} value={name} onChangeText={setName} maxLength={80} editable={!create.isPending} />
    <Field label={t("teams.description")} value={description} onChangeText={setDescription} multiline maxLength={500} editable={!create.isPending} style={{ minHeight: 110, textAlignVertical: "top" }} />
    <Body>{t("teams.selected", { name: chosen?.name ?? "—" })}</Body>
    <Field label={t("teams.community")} placeholder={t("teams.search")} value={search} onChangeText={setSearch} editable={!create.isPending} />
    {search.trim() ? <View className="gap-2">{searchCommunes(search).map(c => <Chip key={c.slug} label={`${c.name} · ${c.department}`} selected={chosen?.slug === c.slug} onPress={() => { if (!create.isPending) { setCommunityId(c.slug); setSearch(""); } }} />)}</View> : null}
  </Screen>;
}
