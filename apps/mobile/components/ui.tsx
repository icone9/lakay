import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Pressable,
  type PressableProps,
  ScrollView,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "~/lib/theme";
import { Emoji, type EmojiName } from "./emoji";
import { FONT, Text } from "./text";

export { Text };

/*
 * Flat & bold kit: warm off-white ground, white cards with big radii, black pill
 * buttons, solid colour tiles, a heavy display face for headlines. No 3D edges, no
 * heavy shadows — colour blocks and type do the work.
 */

// ─── Layout ────────────────────────────────────────────────────────────────────

/**
 * A page with keyboard-aware content and an inset-aware footer. The tab navigator
 * reserves its own dock space; tab pages only need their normal content padding.
 */
export function Screen({
  children,
  footer,
  scroll = true,
  edges = ["top"],
  refreshControl,
  tabBar,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  edges?: ("top" | "bottom")[];
  refreshControl?: React.ComponentProps<typeof ScrollView>["refreshControl"];
  tabBar?: boolean;
}) {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={footer || tabBar ? edges : [...new Set([...edges, "bottom" as const])]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
        {scroll ? (
          <ScrollView
            contentContainerClassName={`px-5 pt-3 gap-6 ${tabBar ? "pb-6" : "pb-8"}`}
            contentContainerStyle={{ width: "100%", maxWidth: 680, alignSelf: "center" }}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
        {footer ? (
          // Padding lives on the inner View: SafeAreaView overwrites its own padding with insets.
          <SafeAreaView edges={["bottom"]} className="bg-background">
            <View className="w-full max-w-[680px] self-center gap-2 px-5 pb-3 pt-3">{footer}</View>
          </SafeAreaView>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function RoundButton({ children, onPress, label, dark }: { children: ReactNode; onPress?: () => void; label: string; dark?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      className={`h-[48px] w-[48px] items-center justify-center rounded-full active:opacity-70 ${dark ? "bg-ink" : "bg-card"}`}
    >
      {children}
    </Pressable>
  );
}

/** Back button, optional title, optional right-hand action. */
export function Header({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View className="min-h-[48px] flex-row items-center justify-between">
      <RoundButton label="Back" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}>
        <ChevronLeft color={colors.ink} size={24} strokeWidth={2.5} />
      </RoundButton>
      {title ? <Text className="mx-3 flex-1 text-center text-[18px] font-bold text-ink" numberOfLines={1}>{title}</Text> : null}
      <View className="min-w-[48px] items-end">{right}</View>
    </View>
  );
}

// ─── Type ──────────────────────────────────────────────────────────────────────

export function Title({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" className="font-display text-[32px] leading-[36px] tracking-tight text-ink">{children}</Text>;
}

/** A headline with one word in colour: "Ann fè Delmas *pi pwòp!*". */
export function Headline({ lead, accent, color = colors.pink }: { lead: string; accent: string; color?: string }) {
  const { width } = useWindowDimensions();
  const size = width < 360 ? 32 : 36;
  return (
    <Text accessibilityRole="header" className="font-display tracking-tight text-ink" style={{ fontSize: size, lineHeight: size + 4 }}>
      {lead}
      {"\n"}
      <Text className="font-display" style={{ color }}>
        {accent}
      </Text>
    </Text>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="mr-3 flex-1 font-display text-[22px] leading-7 tracking-tight text-ink">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** "See all ›" — the quiet link next to a section title. */
export function SeeAll({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} className="flex-row items-center gap-0.5 active:opacity-60">
      <Text className="text-[14px] font-semibold text-muted">{label}</Text>
      <ChevronRight color={colors.muted} size={16} strokeWidth={2.5} />
    </Pressable>
  );
}

export function Body({ children, muted, center }: { children: ReactNode; muted?: boolean; center?: boolean }) {
  return (
    <Text className={`text-[15px] leading-[22px] ${muted ? "text-muted" : "text-ink"} ${center ? "text-center" : ""}`}>
      {children}
    </Text>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text className="text-[12px] font-bold uppercase tracking-[1.5px] text-muted">{children}</Text>;
}

// ─── Press ─────────────────────────────────────────────────────────────────────

/**
 * A tappable block that gives a little: it shrinks a touch under the finger with a light
 * haptic tick. (Named for the earlier 3D style; `edge` and `depth` are no longer drawn.)
 */
export function Press3D({
  face,
  border,
  radius = 28,
  onPress,
  disabled,
  children,
  accessibilityLabel,
  haptic = true,
}: {
  face: string;
  edge?: string;
  border?: string;
  radius?: number;
  depth?: number;
  onPress?: PressableProps["onPress"];
  disabled?: boolean;
  children: ReactNode;
  accessibilityLabel?: string;
  haptic?: boolean;
}) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(0.96, { damping: 15, stiffness: 400 });
        if (haptic && !disabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 12, stiffness: 300 });
      }}
      onPress={onPress}
    >
      <Animated.View style={style}>
        <View style={{ borderRadius: radius, backgroundColor: face, borderWidth: border ? 1.5 : 0, borderColor: border, overflow: "hidden" }}>
          {children}
        </View>
      </Animated.View>
    </Pressable>
  );
}

// ─── Controls ──────────────────────────────────────────────────────────────────

type Variant = "primary" | "lime" | "secondary" | "danger" | "ghost" | "blue" | "gold";

const BUTTON: Record<Exclude<Variant, "ghost">, { face: string; border?: string; text: string; spinner: string }> = {
  primary: { face: colors.ink, text: "text-white", spinner: "#fff" },
  lime: { face: colors.lime, text: "text-ink", spinner: colors.ink },
  blue: { face: colors.blue, text: "text-white", spinner: "#fff" },
  gold: { face: colors.gold, text: "text-ink", spinner: colors.ink },
  danger: { face: colors.redSoft, text: "text-red", spinner: colors.red },
  secondary: { face: colors.card, border: colors.border, text: "text-ink", spinner: colors.ink },
};

/** Pill buttons, 56 pt tall: big enough for gloves, glare and one hand. */
export function Button({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
  small,
}: {
  label: string;
  onPress?: PressableProps["onPress"];
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  small?: boolean;
}) {
  const inactive = disabled || loading;
  const size = small ? "min-h-[44px] px-5 py-2.5" : "min-h-[56px] px-6 py-3";
  const textSize = small ? "text-[14px]" : "text-[16px]";

  if (variant === "ghost") {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        disabled={inactive}
        className={`flex-row items-center justify-center gap-2 ${size} active:opacity-60 ${inactive ? "opacity-40" : ""}`}
      >
        {loading ? <ActivityIndicator color={colors.ink} /> : icon}
        <Text className={`${textSize} shrink text-center font-bold text-ink underline`}>{label}</Text>
      </Pressable>
    );
  }

  const style = inactive && !loading
    ? { face: colors.surface, border: undefined, text: "text-faint", spinner: colors.faint }
    : BUTTON[variant];

  return (
    <Press3D face={style.face} border={style.border} radius={999} onPress={onPress} disabled={inactive} accessibilityLabel={label}>
      <View className={`flex-row items-center justify-center gap-2 ${size}`}>
        {loading ? <ActivityIndicator color={style.spinner} /> : icon}
        <Text className={`${textSize} shrink text-center font-bold ${style.text}`}>{label}</Text>
      </View>
    </Press3D>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`min-h-[44px] flex-row items-center gap-1.5 rounded-full px-4 py-2 active:opacity-80 ${selected ? "bg-ink" : "bg-card"}`}
    >
      {icon}
      <Text className={`text-[14px] font-bold ${selected ? "text-white" : "text-ink"}`}>{label}</Text>
    </Pressable>
  );
}

/** Two-to-four mutually exclusive options in one pill track. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="flex-row rounded-full bg-card p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            className={`min-h-[44px] flex-1 items-center justify-center rounded-full px-2 py-2 ${selected ? "bg-ink" : ""}`}
          >
            <Text className={`text-[14px] font-bold ${selected ? "text-white" : "text-muted"}`}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View className="gap-2">
      {label ? <Text className="text-[14px] font-bold text-ink">{label}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.faint}
        className="min-h-[56px] rounded-2xl bg-card px-4 text-[16px] text-ink"
        style={[{ fontFamily: FONT.medium }, style]}
        {...props}
      />
    </View>
  );
}

// ─── Surfaces ──────────────────────────────────────────────────────────────────

/** Flat white card with a big radius. */
export function Card({ children, onPress, className = "" }: { children: ReactNode; onPress?: () => void; className?: string }) {
  const base = `rounded-[28px] bg-card p-4 ${className}`;
  if (!onPress) return <View className={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} className={`${base} active:opacity-80`}>
      {children}
    </Pressable>
  );
}

export type Tone = "green" | "red" | "blue" | "amber" | "gold" | "purple" | "pink" | "lime" | "cyan" | "muted";

const TONE_BG: Record<Tone, string> = {
  green: "bg-primary-soft",
  red: "bg-red-soft",
  blue: "bg-blue-soft",
  amber: "bg-orange-soft",
  gold: "bg-gold-soft",
  purple: "bg-purple-soft",
  pink: "bg-pink-soft",
  lime: "bg-lime-soft",
  cyan: "bg-cyan-soft",
  muted: "bg-surface",
};
const TONE_TEXT: Record<Tone, string> = {
  green: "text-primary-dark",
  red: "text-red",
  blue: "text-blue-dark",
  amber: "text-amber",
  gold: "text-amber",
  purple: "text-purple",
  pink: "text-pink",
  lime: "text-lime-deep",
  cyan: "text-blue-dark",
  muted: "text-muted",
};
export const TONE_COLOR: Record<Tone, string> = {
  green: colors.primary,
  red: colors.red,
  blue: colors.blue,
  amber: colors.orange,
  gold: colors.goldShadow,
  purple: colors.purple,
  pink: colors.pink,
  lime: colors.limeDeep,
  cyan: colors.cyan,
  muted: colors.muted,
};

export function IconTile({ icon, tone, size = 52 }: { icon: ReactNode; tone: Tone; size?: number }) {
  return (
    <View style={{ width: size, height: size }} className={`items-center justify-center rounded-full ${TONE_BG[tone]}`}>
      {icon}
    </View>
  );
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View className={`self-start rounded-full px-3 py-1 ${TONE_BG[tone]}`}>
      <Text className={`text-[12px] font-bold ${TONE_TEXT[tone]}`}>{label}</Text>
    </View>
  );
}

/** Icon · title/subtitle · trailing. The workhorse of every list. */
export function Row({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} className="flex-row items-center gap-3 py-3 active:opacity-70">
      {icon}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[16px] font-bold text-ink" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-[13px] text-muted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ?? (onPress ? <ChevronRight color={colors.faint} size={20} strokeWidth={2.5} /> : null)}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-px bg-border" />;
}

export function Notice({ tone = "blue", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <View className={`rounded-2xl px-4 py-3 ${TONE_BG[tone]}`}>
      <Text className={`text-[14px] font-semibold leading-5 ${TONE_TEXT[tone]}`}>{children}</Text>
    </View>
  );
}

export function Stat({ value, label, light }: { value: ReactNode; label: string; light?: boolean }) {
  return (
    <View className="flex-1 gap-0.5">
      <Text className={`font-display text-[26px] ${light ? "text-white" : "text-ink"}`}>{value}</Text>
      <Text className={`text-[13px] font-semibold ${light ? "text-white/80" : "text-muted"}`}>{label}</Text>
    </View>
  );
}

/** A solid colour tile with a big number: "28 Netwayaj". */
export function StatTile({ value, label, bg, dark }: { value: ReactNode; label: string; bg: string; dark?: boolean }) {
  return (
    <View style={{ backgroundColor: bg }} className="flex-1 gap-0.5 rounded-[24px] px-[12px] py-4">
      <Text className={`font-display text-[30px] leading-[34px] ${dark ? "text-white" : "text-ink"}`}>{value}</Text>
      <Text className={`text-[13px] font-bold ${dark ? "text-white/85" : "text-ink/75"}`}>{label}</Text>
    </View>
  );
}

/** Rounded bar that fills on mount. */
export function ProgressBar({ value, light, color }: { value: number; light?: boolean; color?: string }) {
  const target = Math.max(0, Math.min(1, value));
  const reducedMotion = useReducedMotion();
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = reducedMotion ? target : withTiming(target, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [target, width, reducedMotion]);
  const fill = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  return (
    <View className={`h-3 overflow-hidden rounded-full ${light ? "bg-white/30" : "bg-surface"}`}>
      <Animated.View style={[{ height: "100%", borderRadius: 999, backgroundColor: color ?? colors.lime }, fill]} />
    </View>
  );
}

/** A number that counts up to its value — points feel earned, not printed. */
export function CountUp({ value, format = (n: number) => String(n), className, duration = 900 }: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = reducedMotion ? value : withTiming(value, { duration, easing: Easing.out(Easing.cubic) });
  }, [value, duration, progress, reducedMotion]);
  useAnimatedReaction(
    () => Math.round(progress.value),
    (n, prev) => {
      if (n !== prev) runOnJS(setShown)(n);
    },
  );
  return <Text className={className}>{format(shown)}</Text>;
}

/** Points balance as a chip, always one tap from the profile. */
export function PointsChip({ points, onPress }: { points: number; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="min-h-[44px] flex-row items-center gap-1.5 rounded-full bg-card pl-2 pr-4 active:opacity-70">
      <Emoji name="gemStone" size={26} />
      <Text className="font-display text-[18px] text-ink">{points}</Text>
    </Pressable>
  );
}

// ─── People ────────────────────────────────────────────────────────────────────

const AVATAR_TONES: Tone[] = ["lime", "purple", "pink", "cyan", "amber"];

function toneFor(seed: string): Tone {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(h) % AVATAR_TONES.length]!;
}

export function Avatar({ name, seed, size = 40 }: { name: string; seed?: string; size?: number }) {
  const tone = toneFor(seed ?? name);
  const initials = (name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className={`items-center justify-center ${TONE_BG[tone]}`}>
      <Text className={`font-display ${TONE_TEXT[tone]}`} style={{ fontSize: size * 0.38 }}>
        {initials || "?"}
      </Text>
    </View>
  );
}

export function AvatarStack({ people, max = 5 }: { people: { id: string; name: string }[]; max?: number }) {
  const extra = people.length - max;
  return (
    <View className="flex-row items-center">
      {people.slice(0, max).map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -10 }} className="rounded-full border-2 border-background">
          <Avatar name={p.name} seed={p.id} size={34} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={{ marginLeft: -10 }} className="h-9 w-9 items-center justify-center rounded-full border-2 border-background bg-ink">
          <Text className="text-[12px] font-bold text-white">+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator color={colors.ink} size="large" />
    </View>
  );
}

/** "1  Take a photo" — numbered form steps. */
export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-ink">
          <Text className="text-[14px] font-bold text-white">{n}</Text>
        </View>
        <Text className="text-[17px] font-bold text-ink">{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Friendly "nothing here yet": a big 3D icon, a message, an optional action. */
export function EmptyState({ emoji, message, action }: { emoji: EmojiName; message: string; action?: ReactNode }) {
  return (
    <View className="items-center gap-3 rounded-[28px] bg-card px-6 py-6">
      <Emoji name={emoji} size={64} />
      <Text className="text-center text-[15px] leading-[22px] text-muted">{message}</Text>
      {action ? <View className="self-stretch">{action}</View> : null}
    </View>
  );
}

/** Shown instead of an endless spinner when the API can't be reached. */
export function ConnectionError({ title, body, retryLabel, onRetry, retrying }: {
  title: string;
  body: string;
  retryLabel: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <SafeAreaView className="flex-1 items-center justify-center gap-5 bg-background px-8">
      <Emoji name="globeShowingAmericas" size={96} />
      <Text className="text-center font-display text-[26px] leading-[30px] text-ink">{title}</Text>
      <Text className="text-center text-[15px] leading-[22px] text-muted">{body}</Text>
      <View className="self-stretch">
        <Button label={retryLabel} onPress={onRetry} loading={retrying} />
      </View>
    </SafeAreaView>
  );
}
