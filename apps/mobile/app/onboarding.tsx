import { DEPARTMENTS } from "@lakay/db/communities";
import { communeAt, communeBySlug, searchCommunes } from "@lakay/db/places";
import { router, useLocalSearchParams } from "expo-router";
import { Check, LocateFixed, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { FONT, Text } from "~/components/text";
import { Button, Divider, Field, Notice, Screen, Section, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { lastKnownPosition } from "~/lib/location";
import { cleanupReturnPath } from "~/lib/reminder-plan";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/** Name + home commune. 140 communes, so: GPS suggestion first, then search, grouped by department. */
export default function Onboarding() {
  const { t, errorText } = useI18n();
  const { returnTo: destination } = useLocalSearchParams<{ returnTo?: string }>();
  const returnTo = cleanupReturnPath(destination);
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const update = trpc.me.update.useMutation();
  const [name, setName] = useState("");
  const [communityId, setCommunityId] = useState<string | null>(null);
  const [suggestedId, setSuggestedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (me.data?.name) setName((n) => n || me.data.name);
    if (me.data?.communityId) setCommunityId((c) => c ?? me.data.communityId);
  }, [me.data]);

  // If the phone already knows where it is, offer that commune up front.
  useEffect(() => {
    lastKnownPosition()
      .then((pos) => {
        if (pos) setSuggestedId(communeAt(pos).slug);
      })
      .catch(() => undefined);
  }, []);

  const groups = useMemo(() => {
    const matches = searchCommunes(query);
    return DEPARTMENTS.map((department) => ({
      department,
      communes: matches.filter((c) => c.department === department),
    })).filter((g) => g.communes.length > 0);
  }, [query]);

  const chosen = communeBySlug(communityId);
  const suggested = communeBySlug(suggestedId);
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

        {suggested && suggested.slug !== communityId ? (
          <Pressable
            onPress={() => setCommunityId(suggested.slug)}
            className="flex-row items-center gap-3 rounded-[24px] bg-lime p-4 active:opacity-80"
          >
            <LocateFixed color={colors.ink} size={20} />
            <Text className="flex-1 text-[15px] font-bold text-ink">
              {t("onboarding.suggested", { name: suggested.name })}
            </Text>
            <Text className="text-[14px] font-bold text-ink underline">{t("onboarding.useThis")}</Text>
          </Pressable>
        ) : null}

        <View className="h-14 flex-row items-center gap-2 rounded-full bg-card px-4">
          <Search color={colors.faint} size={20} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("onboarding.search")}
            placeholderTextColor={colors.faint}
            autoCorrect={false}
            className="h-full flex-1 text-base text-ink"
            style={{ fontFamily: FONT.medium }}
          />
        </View>

        {groups.length === 0 ? <Notice tone="muted">{t("onboarding.noResults")}</Notice> : null}

        {groups.map((g) => (
          <View key={g.department} className="gap-1.5">
            <Text className="px-1 pt-2 text-[12px] font-bold uppercase tracking-widest text-muted">{g.department}</Text>
            <View className="rounded-[28px] bg-card px-4">
              {g.communes.map((c, i) => {
                const selected = c.slug === communityId;
                return (
                  <View key={c.slug}>
                    {i > 0 ? <Divider /> : null}
                    <Pressable
                      onPress={() => setCommunityId(c.slug)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      className="min-h-14 flex-row items-center gap-3 py-2.5 active:opacity-70"
                    >
                      <View className="flex-1">
                        <Text className={`text-[16px] font-bold ${selected ? "text-lime-deep" : "text-ink"}`}>{c.name}</Text>
                        {c.name !== c.official ? <Text className="text-[12px] text-muted">{c.official}</Text> : null}
                      </View>
                      {selected ? (
                        <View className="h-7 w-7 items-center justify-center rounded-full bg-ink">
                          <Check color={colors.lime} size={14} strokeWidth={3} />
                        </View>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </Section>
    </Screen>
  );
}
