import type { PointReason } from "@lakay/db/rules";
import { LEVELS } from "@lakay/db/rules";
import { router } from "expo-router";
import { Lock, MapPin } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { Text } from "~/components/text";
import { Button, Card, Divider, EmptyState, Header, Loading, Notice, ProgressBar, Row, Screen, Section, StatTile } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { type BadgeKey, badgesFor } from "~/lib/badges";
import { formatNumber, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const BADGE_EMOJI: Record<BadgeKey, EmojiName> = {
  firstReport: "roundPushpin",
  firstCleanup: "seedling",
  organizer: "megaphone",
  hotspotFixed: "sparkles",
  regular: "fire",
  champion: "crown",
};

export default function Profile() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const history = trpc.me.history.useQuery();

  const m = me.data;
  const level = m?.level;
  const nextLevel = level && level.next !== null ? LEVELS[level.index + 1] : null;
  const floor = level ? LEVELS[level.index]!.min : 0;
  const progress = m && level && level.next !== null ? (m.points - floor) / (level.next - floor) : 1;
  const badges = m ? badgesFor(m.stats) : [];
  // Earned first: the shelf shows off what you have, then what's next.
  const shelf = [...badges].sort((a, b) => Number(b.earned) - Number(a.earned));
  const initials = (m?.name ?? "?").split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");

  async function signOut() {
    await authClient.signOut();
    void utils.invalidate();
    router.replace("/sign-in");
  }

  if (me.isPending) return <Loading />;

  return (
    <Screen>
      <Header />
      <Text className="font-display text-[34px] leading-[38px] tracking-tight text-ink">{t("profile.title")}</Text>

      {me.error ? <><Notice tone="red">{errorText(me.error)}</Notice><Button label={t("common.retry")} onPress={() => { void me.refetch(); }} /></> : null}

      {m && level ? (
        <>
          {/* Identity card */}
          <View className="gap-5 overflow-hidden rounded-[32px] bg-pink-soft p-5">
            <View className="flex-row gap-4">
              <View className="flex-1 gap-2">
                <View className="flex-row items-center gap-1.5 self-start rounded-full bg-white px-3 py-1">
                  <Emoji name="glowingStar" size={16} />
                  <Text className="text-[12px] font-bold text-ink">{t(`levels.${level.key}`)}</Text>
                </View>
                <Text className="font-display text-[34px] leading-[36px] text-ink" numberOfLines={2}>{m.name}</Text>
                <Pressable
                  onPress={() => router.push("/area")}
                  accessibilityRole="button"
                  accessibilityHint={t("changeArea.title")}
                  className="flex-row items-center gap-1 self-start py-1 active:opacity-70"
                >
                  <MapPin color={colors.muted} size={14} strokeWidth={2.5} />
                  <Text className="text-[14px] font-semibold text-ink/80 underline">{m.communityName ?? t("changeArea.title")}</Text>
                </Pressable>
              </View>
              <View className="h-[104px] w-[104px] items-center justify-center rounded-[26px] bg-white">
                <Text className="font-display text-[40px] text-pink">{initials}</Text>
              </View>
            </View>
            <View className="gap-2">
              <View className="flex-row justify-between">
                <Text className="text-[13px] font-bold text-ink">{formatNumber(m.points)} pwen</Text>
                {level.next !== null ? <Text className="text-[13px] font-bold text-muted">{formatNumber(level.next)} pwen</Text> : null}
              </View>
              <ProgressBar value={progress} color={colors.pink} />
              <Text className="text-[13px] font-semibold text-ink/80">
                {nextLevel && level.next !== null
                  ? t("profile.nextLevel", { n: level.next - m.points, level: t(`levels.${nextLevel.key}`) })
                  : t("profile.maxLevel")}
              </Text>
            </View>
          </View>

          {/* Stats */}
          <View className="flex-row gap-2.5">
            <StatTile value={m.stats.cleanups} label={t("home.cleanups")} bg={colors.lime} />
            <StatTile value={badges.filter((b) => b.earned).length} label={t("profile.badgesLabel")} bg={colors.cyan} />
            <StatTile value={m.stats.reports} label={t("home.reports")} bg={colors.orange} />
          </View>
        </>
      ) : null}

      {/* Trophy shelf */}
      <Section title={t("profile.shelf")}>
        <Card className="px-4 py-1">
          {shelf.map((b, i) => (
            <View key={b.key}>
              {i > 0 ? <Divider /> : null}
              <Row
                icon={
                  <View className={`h-14 w-14 items-center justify-center rounded-2xl ${b.earned ? "bg-gold-soft" : "bg-surface"}`}>
                    <View style={{ opacity: b.earned ? 1 : 0.55 }}>
                      <Emoji name={BADGE_EMOJI[b.key]} size={36} />
                    </View>
                  </View>
                }
                title={t(`badges.${b.key}`)}
                subtitle={t(`badgeHow.${b.key}`)}
                trailing={b.earned ? <Emoji name="checkMarkButton" size={24} /> : <Lock color={colors.faint} size={18} strokeWidth={2.5} />}
              />
            </View>
          ))}
        </Card>
      </Section>

      {/* Points history */}
      <Section title={t("profile.history")}>
        {history.error ? <><Notice tone="red">{errorText(history.error)}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={() => { void history.refetch(); }} /></> : null}
        {history.data?.length === 0 ? <EmptyState emoji="gemStone" message={t("profile.noHistory")} /> : null}
        {history.data && history.data.length > 0 ? (
          <Card className="px-4 py-1">
            {history.data.map((h, i) => (
              <View key={h.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  title={t(`profile.reasons.${h.reason as PointReason}`)}
                  subtitle={formatWhen(h.createdAt)}
                  trailing={
                    <View className="rounded-full bg-lime px-3 py-1">
                      <Text className="text-[13px] font-bold text-ink">+{h.amount}</Text>
                    </View>
                  }
                />
              </View>
            ))}
          </Card>
        ) : null}
      </Section>

      <Button label={t("households.title")} variant="secondary" onPress={() => router.push("/households")} />
      <Button label={t("providers.mine")} variant="secondary" onPress={() => router.push({ pathname: "/providers", params: { view: "mine" } })} />
      <Button label={t("funds.mine")} variant="secondary" onPress={() => router.push("/payouts")} />
      <Button label={t("claims.mine")} variant="secondary" onPress={() => router.push("/claims")} />
      <Button label={t("funds.giveLakay")} variant="secondary" onPress={() => router.push("/give")} />
      <Button label={t("billing.number")} variant="secondary" onPress={() => router.push("/payout-number")} />
      {m?.role === "admin" ? <Button label={t("admin.open")} variant="secondary" onPress={() => router.push("/admin")} /> : null}

      <Button label={t("profile.signOut")} variant="secondary" onPress={signOut} />
    </Screen>
  );
}
