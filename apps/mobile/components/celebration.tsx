import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useEffect, useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { resolveMediaUrl } from "~/lib/config";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { Emoji } from "./emoji";
import { Text } from "./text";
import { CountUp } from "./ui";

const CONFETTI = [colors.lime, colors.purple, colors.pink, colors.orange, colors.cyan];

/** A short burst of confetti, skipped when reduced motion is enabled. */
function Confetti() {
  const { width } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        x: Math.random() * width,
        delay: Math.random() * 300,
        color: CONFETTI[i % CONFETTI.length]!,
        size: 6 + Math.random() * 6,
        spin: (Math.random() - 0.5) * 720,
      })),
    [width],
  );
  return (
    <View pointerEvents="none" className="absolute inset-x-0 top-0 h-96 overflow-hidden">
      {pieces.map((p, i) => (
        <Piece key={i} {...p} />
      ))}
    </View>
  );
}

function Piece({ x, delay, color, size, spin }: { x: number; delay: number; color: string; size: number; spin: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(delay, withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }));
  }, [delay, progress]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - progress.value * 0.9,
    transform: [{ translateY: -20 + progress.value * 380 }, { rotate: `${progress.value * spin}deg` }],
  }));
  return (
    <Animated.View
      style={[{ position: "absolute", left: x, top: 0, width: size, height: size * 0.5, borderRadius: 2, backgroundColor: color }, style]}
    />
  );
}

export function Celebration({
  title,
  people,
  bags,
  beforeUrl,
  afterUrl,
  pointsEarned,
}: {
  title: string;
  people: number;
  bags: number;
  beforeUrl: string | null;
  afterUrl: string | null;
  pointsEarned: number;
}) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const pop = useSharedValue(0.6);
  const party = useSharedValue(0);

  useEffect(() => {
    pop.value = reducedMotion ? 1 : withDelay(250, withSpring(1, { damping: 18, stiffness: 180 }));
    party.value = reducedMotion ? 1 : withSpring(1, { damping: 18, stiffness: 160 });
    if (pointsEarned > 0) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [pop, party, pointsEarned, reducedMotion]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const partyStyle = useAnimatedStyle(() => ({
    transform: [{ scale: party.value }, { rotate: `${(1 - party.value) * -40}deg` }],
  }));

  return (
    <View className="gap-5">
      {reducedMotion ? null : <Confetti />}
      <View className="items-center gap-1 pt-2">
        <Animated.View style={partyStyle}>
          <Emoji name="partyPopper" size={76} />
        </Animated.View>
        <Text className="text-center font-display text-[34px] leading-[40px] text-ink">{t("cleanup.verifiedTitle")}</Text>
        <Text className="px-2 text-center text-[16px] leading-6 font-semibold text-muted">{title}</Text>
      </View>

      <View className="flex-row gap-2">
        <Labeled label={t("cleanup.before")} tone={colors.red} url={beforeUrl} />
        <Labeled label={t("cleanup.after")} tone={colors.primary} url={afterUrl} />
      </View>

      <View className="flex-row gap-3">
        <Tile emoji="peopleHugging" value={people} label={t("cleanupX.people")} tone="bg-cyan" />
        <Tile emoji="shoppingBags" value={bags} label={t("cleanupX.bags")} tone="bg-orange" />
      </View>

      {pointsEarned > 0 ? (
        // Animated.View only carries the transform; NativeWind classes don't reach it.
        <Animated.View style={popStyle}>
          <View className="flex-row items-center gap-4 rounded-[28px] bg-lime px-5 py-5">
            <Emoji name="gemStone" size={56} />
            <View>
              <CountUp value={pointsEarned} format={(n) => `+${n}`} duration={1200} className="font-display text-[44px] leading-[46px] text-ink" />
              <Text className="text-[15px] font-bold text-ink/75">{t("cleanupX.pointsEarned")}</Text>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Labeled({ label, tone, url }: { label: string; tone: string; url: string | null }) {
  return (
    <View className="flex-1">
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ aspectRatio: 0.95, borderRadius: 24, backgroundColor: colors.surface }} contentFit="cover" />
      <View style={{ backgroundColor: tone }} className="absolute left-2.5 top-2.5 rounded-full px-3 py-1">
        <Text className="text-[12px] font-bold text-white">{label}</Text>
      </View>
    </View>
  );
}

function Tile({ emoji, value, label, tone }: { emoji: "peopleHugging" | "shoppingBags"; value: number; label: string; tone: string }) {
  return (
    <View className={`flex-1 flex-row items-center gap-3 rounded-[24px] px-4 py-4 ${tone}`}>
      <Emoji name={emoji} size={40} />
      <View>
        <Text className="font-display text-[28px] text-ink">{value}</Text>
        <Text className="-mt-1 text-[13px] font-bold text-ink/70">{label}</Text>
      </View>
    </View>
  );
}
