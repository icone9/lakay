import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { Sparkles } from "lucide-react-native";
import { useEffect, useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { resolveMediaUrl } from "~/lib/config";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { Text } from "./text";
import { Stat } from "./ui";

const CONFETTI = [colors.primary, colors.gold, colors.red, colors.blue];

/** Twenty-four flat pieces, falling once. Felt, not decorative wallpaper. */
function Confetti() {
  const { width } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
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
  const pop = useSharedValue(0.6);

  useEffect(() => {
    pop.value = withDelay(250, withSpring(1, { damping: 9, stiffness: 140 }));
    if (pointsEarned > 0) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [pop, pointsEarned]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <View className="gap-5">
      <Confetti />
      <View className="items-center gap-1 pt-2">
        <Text className="text-[30px] font-extrabold text-primary-dark">{t("cleanup.verifiedTitle")}</Text>
        <Text className="text-base font-semibold text-muted">{title}</Text>
      </View>

      <View className="flex-row gap-2">
        <Labeled label={t("cleanup.before")} tone={colors.red} url={beforeUrl} />
        <Labeled label={t("cleanup.after")} tone={colors.primary} url={afterUrl} />
      </View>

      <View className="flex-row rounded-3xl bg-card px-5 py-4">
        <Stat value={people} label={t("cleanupX.people")} />
        <Stat value={bags} label={t("cleanupX.bags")} />
      </View>

      {pointsEarned > 0 ? (
        // Animated.View only carries the transform; NativeWind classes don't reach it.
        <Animated.View style={popStyle}>
          <View className="flex-row items-center gap-4 rounded-3xl bg-gold px-5 py-4">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-white/40">
              <Sparkles color={colors.primaryDark} size={26} />
            </View>
            <View>
              <Text className="text-[30px] font-extrabold leading-9 text-primary-dark">+{pointsEarned}</Text>
              <Text className="text-[14px] font-bold text-primary-dark">{t("cleanupX.pointsEarned")}</Text>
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
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ height: 200, borderRadius: 22, backgroundColor: colors.border }} contentFit="cover" />
      <View style={{ backgroundColor: tone }} className="absolute left-2.5 top-2.5 rounded-full px-3 py-1">
        <Text className="text-[12px] font-bold text-white">{label}</Text>
      </View>
    </View>
  );
}
