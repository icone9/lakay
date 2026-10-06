import { LEVELS } from "@lakay/db/rules";
import { router } from "expo-router";
import { Crown, Flame, Lock, MapPin, Sparkles, Sprout, Users, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "~/components/text";
import { Avatar, Body, Button, Card, Divider, Header, IconTile, ProgressBar, Row, Screen, Section, Stat } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { type BadgeKey, badgesFor } from "~/lib/badges";
import { formatNumber, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const BADGE_ICON: Record<BadgeKey, { icon: LucideIcon; tone: "red" | "green" | "blue" | "gold" | "amber" }> = {
  firstReport: { icon: MapPin, tone: "red" },
  firstCleanup: { icon: Sprout, tone: "green" },
  organizer: { icon: Users, tone: "blue" },
  hotspotFixed: { icon: Sparkles, tone: "green" },
  regular: { icon: Flame, tone: "amber" },
  champion: { icon: Crown, tone: "gold" },
};

const TONE_FG = { red: colors.red, green: colors.primary, blue: colors.blue, gold: colors.amber, amber: colors.amber };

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
            <View className="rounded-full bg-gold px-3 py-1">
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
            const { icon: Icon, tone } = BADGE_ICON[b.key];
            return (
              <View key={b.key} className={`w-[31.5%] items-center gap-2 rounded-3xl bg-card px-2 py-4 ${b.earned ? "" : "opacity-45"}`}>
                <IconTile
                  size={52}
                  tone={b.earned ? tone : "muted"}
                  icon={b.earned ? <Icon color={TONE_FG[tone]} size={26} /> : <Lock color={colors.faint} size={22} />}
                />
                <Text className="text-center text-[12px] font-bold leading-4 text-ink" numberOfLines={2}>
                  {t(`badges.${b.key}`)}
                </Text>
              </View>
            );
          })}
        </View>
      </Section>

      <Section title={t("profile.history")}>
        {history.data?.length === 0 ? <Body muted>{t("profile.noHistory")}</Body> : null}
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
