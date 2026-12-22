import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AreaPicker } from "~/components/area-picker";
import { Body, Button, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

/** Change the home area from the profile: the same picker as onboarding. */
export default function ChangeArea() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const update = trpc.me.update.useMutation();
  const [communityId, setCommunityId] = useState<string | null>(null);
  useEffect(() => {
    if (me.data?.communityId) setCommunityId((c) => c ?? me.data.communityId);
  }, [me.data]);

  if (me.isPending) return <Loading />;
  const current = me.data?.communityId ?? null;
  const changed = Boolean(communityId) && communityId !== current;

  async function save() {
    if (!communityId || !changed) return;
    await update.mutateAsync({ communityId });
    await Promise.all([utils.me.invalidate(), utils.communities.invalidate(), utils.leaderboard.invalidate(), utils.cleanups.invalidate()]);
    router.back();
  }

  return (
    <Screen
      footer={
        <>
          {update.error ? <Notice tone="red">{errorText(update.error)}</Notice> : null}
          <Button label={changed ? t("changeArea.save") : t("changeArea.same")} onPress={save} loading={update.isPending} disabled={!changed} />
        </>
      }
    >
      <Header />
      <Title>{t("changeArea.title")}</Title>
      <Body muted>{t("changeArea.hint")}</Body>
      <AreaPicker value={communityId} onChange={setCommunityId} />
      {changed ? <Notice tone="muted">{t("changeArea.voteNote")}</Notice> : null}
    </Screen>
  );
}
