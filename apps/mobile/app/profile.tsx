import { LEVELS } from "@lakay/db/rules";
import { router } from "expo-router";
import { MapPin } from "lucide-react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { View } from "react-native";
import { Text } from "~/components/text";
import { Avatar, Button, Card, Divider, EmptyState, Header, IconTile, ProgressBar, Row, Screen, Section, Stat } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { type BadgeKey, badgesFor } from "~/lib/badges";
import { formatNumber, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/** Each badge is a 3D object on a coloured tile; locked ones are a padlock. */
const BADGE: Record<BadgeKey, { emoji: EmojiName; tone: "red" | "green" | "blue" | "gold" | "amber" | "purple" }> = {
  firstReport: { emoji: "roundPushpin", tone: "red" },
  firstCleanup: { emoji: "seedling", tone: "green" },
  organizer: { emoji: "megaphone", tone: "blue" },
  hotspotFixed: { emoji: "sparkles", tone: "purple" },
  regular: { emoji: "fire", tone: "amber" },
  champion: { emoji: "crown", tone: "gold" },
};

export default function Profile() {
  const { t } = useI18n();
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const history = trpc.me.history.useQuery();

  const m = me.data;
  const level = m?.level;
  const next = level && level.next !== null ? LEVELS[level.index + 1] : null;
  const progress =
    m && level && level.next !== null ? (m.points - LEVELS[level.index]!.min) / (level.next - LEVELS[level.index]!.min) : 1;
  const badges = m ? badgesFor(m.stats) : [];
  const earnedCount = badges.filter((b) => b.earned).length;

  async function signOut() {
    await authClient.signOut();
    void utils.invalidate();
    router.replace("/sign-in");
  }

  return (
    <Screen>
      <Header />
      <View className="flex-row items-center gap-4 pt-2">
        <Avatar name={m?.name ?? ""} seed={m?.id} size={72} />
        <View className="flex-1 gap-1">
          <Text className="text-[24px] font-extrabold text-ink" numberOfLines={1}>{m?.name}</Text>
          <View className="flex-row items-center gap-1">
            <MapPin color={colors.muted} size={14} />
            <Text className="text-[14px] font-semibold text-muted">{m?.communityName}</Text>
          </View>
        </View>
      </View>

      {m && level ? (
        <Card className="gap-4 p-5">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5 rounded-xl border-b-[3px] border-gold-shadow bg-gold px-3 py-1">
              <Emoji name="glowingStar" size={18} />
              <Text className="text-[12px] font-extrabold text-primary-dark">
                {t("homeX.levelPill", { n: level.index + 1, name: t(`levels.${level.key}`) })}
              </Text>
            </View>
            <Text className="text-[15px] font-extrabold text-ink">
              {formatNumber(m.points)} {t("common.pointsShort")}
            </Text>
          </View>
          <View className="gap-2">
            <ProgressBar value={progress} />
            {next && level.next !== null ? (
              <Text className="text-[12px] font-semibold text-muted">
                {t("profile.nextLevel", { n: level.next - m.points, level: t(`levels.${next.key}`) })}
              </Text>
            ) : null}
          </View>
          <Divider />
          <View className="flex-row">
            <Stat value={m.stats.cleanups} label={t("home.cleanups")} />
            <Stat value={m.stats.organized} label={t("profile.organized")} />
            <Stat value={m.stats.reports} label={t("home.reports")} />
          </View>
        </Card>
      ) : null}

      <Section
        title={t("badges.title")}
        action={<Text className="text-[13px] font-bold text-muted">{t("badges.earned", { n: earnedCount, total: badges.length })}</Text>}
      >
        <View className="flex-row flex-wrap justify-between gap-y-3">
          {badges.map((b) => {
            const { emoji, tone } = BADGE[b.key];
            return (
              <View
                key={b.key}
                className={`w-[31.5%] items-center gap-2 rounded-3xl border-2 border-b-4 px-2 py-4 ${b.earned ? "border-border bg-card" : "border-border bg-surface"}`}
              >
                <IconTile size={64} tone={b.earned ? tone : "muted"} icon={<View style={{ opacity: b.earned ? 1 : 0.5 }}><Emoji name={b.earned ? emoji : "locked"} size={42} /></View>} />
                <Text className={`text-center text-[13px] font-extrabold leading-4 ${b.earned ? "text-ink" : "text-faint"}`} numberOfLines={2}>
                  {t(`badges.${b.key}`)}
                </Text>
              </View>
            );
          })}
        </View>
      </Section>

      <Section title={t("profile.history")}>
        {history.data?.length === 0 ? <EmptyState emoji="gemStone" message={t("profile.noHistory")} /> : null}
        {history.data && history.data.length > 0 ? (
          <Card className="py-1">
            {history.data.map((h, i) => (
              <View key={h.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  title={t(`profile.reasons.${h.reason as "cleanupAttended" | "cleanupOrganized" | "reportCleaned"}`)}
                  subtitle={formatWhen(h.createdAt)}
                  trailing={<Text className="text-[16px] font-extrabold text-primary">+{h.amount}</Text>}
                />
              </View>
            ))}
          </Card>
        ) : null}
      </Section>

      <Button label={t("profile.signOut")} variant="secondary" onPress={signOut} />
    </Screen>
  );
}
