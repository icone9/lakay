import { communeBySlug } from "@lakay/db/places";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { AreaPicker } from "~/components/area-picker";
import { Text } from "~/components/text";
import { Button, Field, Notice, Screen, Section, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { authReturnPath } from "~/lib/auth-return";
import { trpc } from "~/lib/trpc";

/** Name + home commune: the phone's position first, then the map of Haiti or a search. */
export default function Onboarding() {
  const { t, errorText } = useI18n();
  const { returnTo: destination } = useLocalSearchParams<{ returnTo?: string }>();
  const returnTo = authReturnPath(destination);
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const update = trpc.me.update.useMutation();
  const [name, setName] = useState("");
  const [communityId, setCommunityId] = useState<string | null>(null);

  useEffect(() => {
    if (me.data?.name) setName((n) => n || me.data.name);
    if (me.data?.communityId) setCommunityId((c) => c ?? me.data.communityId);
  }, [me.data]);

  const chosen = communeBySlug(communityId);
  const valid = Boolean(chosen) && name.trim().length >= 2;

  async function finish() {
    if (!valid || !communityId) return;
    await update.mutateAsync({ name: name.trim(), communityId });
    await utils.me.get.invalidate();
    await utils.cleanups.invalidate();
    router.replace(returnTo ?? "/");
  }

  return (
    <Screen
      footer={
        <>
          {update.error ? <Notice tone="red">{errorText(update.error)}</Notice> : null}
          {chosen ? (
            <Text className="text-center text-[13px] font-semibold text-muted">
              {t("onboarding.chosen", { name: chosen.name })}
            </Text>
          ) : null}
          <Button label={t("onboarding.start")} onPress={finish} loading={update.isPending} disabled={!valid} />
        </>
      }
    >
      <View className="pt-6">
        <Title>{t("onboarding.title")}</Title>
      </View>
      <Field
        label={t("onboarding.nameLabel")}
        placeholder={t("onboarding.namePlaceholder")}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        maxLength={40}
      />

      <Section title={t("onboarding.communityLabel")}>
        <Text className="text-[14px] leading-5 text-muted">{t("onboarding.communityHint")}</Text>
        <AreaPicker value={communityId} onChange={setCommunityId} />
      </Section>
    </Screen>
  );
}
