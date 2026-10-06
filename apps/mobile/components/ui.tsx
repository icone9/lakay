import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "~/lib/theme";
import { Emoji, type EmojiName } from "./emoji";
import { FONT, Text } from "./text";

export { Text };

/*
 * Bold & playful kit. The signature is the chunky 3D edge: every button and card sits
 * on a darker 4 pt "shadow" that it presses down into when tapped.
 */

// ─── Layout ────────────────────────────────────────────────────────────────────

/**
 * A page. `footer` sticks to the bottom above the home indicator — where the one
 * primary action of a screen lives, reachable with a thumb.
 */
export function Screen({
  children,
  footer,
  scroll = true,
  edges = ["top"],
  refreshControl,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  edges?: ("top" | "bottom")[];
  refreshControl?: React.ComponentProps<typeof ScrollView>["refreshControl"];
}) {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerClassName="px-5 pb-10 pt-3 gap-6"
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
        <SafeAreaView edges={["bottom"]} className="border-t-2 border-border bg-card">
          <View className="gap-2 px-5 pb-2 pt-3">{footer}</View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

/** Back button, optional centred title, optional right-hand action. */
export function Header({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View className="h-12 flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}
        className="h-11 w-11 items-center justify-center rounded-2xl border-2 border-border bg-card active:opacity-70"
      >
        <ChevronLeft color={colors.ink} size={24} strokeWidth={2.75} />
      </Pressable>
      {title ? <Text className="text-[18px] font-extrabold text-ink">{title}</Text> : null}
      <View className="min-w-11 items-end">{right}</View>
    </View>
  );
}

// ─── Type ──────────────────────────────────────────────────────────────────────

export function Title({ children }: { children: ReactNode }) {
  return <Text className="text-[30px] font-black leading-[36px] text-ink">{children}</Text>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-[20px] font-black text-ink">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Body({ children, muted, center }: { children: ReactNode; muted?: boolean; center?: boolean }) {
  return (
    <Text className={`text-[16px] leading-[23px] ${muted ? "text-muted" : "text-ink"} ${center ? "text-center" : ""}`}>
      {children}
    </Text>
  );
}

// ─── 3D press ──────────────────────────────────────────────────────────────────

/**
 * The chunky press: a face on a darker edge. Pressing drops the face onto the edge,
 * with a light haptic tick — the feel that makes it a game rather than a form.
 */
export function Press3D({
  face,
  edge,
  border,
  radius = 18,
  depth = 4,
  onPress,
  disabled,
  children,
  accessibilityLabel,
  haptic = true,
}: {
  face: string;
  edge: string;
  border?: string;
  radius?: number;
  depth?: number;
  onPress?: PressableProps["onPress"];
  disabled?: boolean;
  children: ReactNode;
  accessibilityLabel?: string;
  haptic?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={() => {
        if (haptic && !disabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      onPress={onPress}
    >
      {({ pressed }) => (
        <View style={{ borderRadius: radius, backgroundColor: edge, paddingBottom: pressed ? 0 : depth, marginTop: pressed ? depth : 0 }}>
          <View
            style={{
              borderRadius: radius,
              backgroundColor: face,
              borderWidth: border ? 2 : 0,
              borderColor: border,
            }}
          >
            {children}
          </View>
        </View>
      )}
    </Pressable>
  );
}

// ─── Controls ──────────────────────────────────────────────────────────────────

type Variant = "primary" | "secondary" | "danger" | "ghost" | "blue" | "gold";

const BUTTON: Record<Exclude<Variant, "ghost">, { face: string; edge: string; border?: string; text: string; spinner: string }> = {
  primary: { face: colors.primary, edge: colors.primaryShadow, text: "text-white", spinner: "#fff" },
  blue: { face: colors.blue, edge: colors.blueShadow, text: "text-white", spinner: "#fff" },
  gold: { face: colors.gold, edge: colors.goldShadow, text: "text-ink", spinner: colors.ink },
  danger: { face: colors.red, edge: colors.redShadow, text: "text-white", spinner: "#fff" },
  secondary: { face: colors.card, edge: colors.border, border: colors.border, text: "text-blue-dark", spinner: colors.blue },
};

/** 56 pt tall, uppercase, chunky. Big enough for gloves, glare and one hand. */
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
  const height = small ? "h-11 px-4" : "h-14 px-5";
  const textSize = small ? "text-[14px]" : "text-[16px]";

  if (variant === "ghost") {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        disabled={inactive}
        className={`flex-row items-center justify-center gap-2 ${height} active:opacity-60 ${inactive ? "opacity-40" : ""}`}
      >
        {loading ? <ActivityIndicator color={colors.blue} /> : icon}
        <Text className={`${textSize} font-extrabold uppercase tracking-wider text-blue`}>{label}</Text>
      </Pressable>
    );
  }

  // Disabled buttons go flat and grey, like a locked lesson.
  const style = inactive && !loading
    ? { face: colors.border, edge: colors.borderDark, border: undefined, text: "text-faint", spinner: colors.faint }
    : BUTTON[variant];

  return (
    <Press3D face={style.face} edge={style.edge} border={style.border} onPress={onPress} disabled={inactive} accessibilityLabel={label}>
      <View className={`flex-row items-center justify-center gap-2 ${height}`}>
        {loading ? <ActivityIndicator color={style.spinner} /> : icon}
        <Text className={`${textSize} font-black uppercase tracking-wider ${style.text}`}>{label}</Text>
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
      className={`h-11 flex-row items-center gap-1.5 rounded-2xl border-2 border-b-4 px-4 active:opacity-80 ${selected ? "border-blue bg-blue-soft" : "border-border bg-card"}`}
    >
      {icon}
      <Text className={`text-[14px] font-extrabold ${selected ? "text-blue-dark" : "text-muted"}`}>{label}</Text>
    </Pressable>
  );
}

/** Two-to-four mutually exclusive options in one track. */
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
    <View className="flex-row gap-1 rounded-2xl border-2 border-border bg-surface p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            className={`h-10 flex-1 items-center justify-center rounded-xl ${selected ? "border-2 border-blue bg-blue-soft" : ""}`}
          >
            <Text className={`text-[14px] font-extrabold ${selected ? "text-blue-dark" : "text-muted"}`}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View className="gap-2">
      {label ? <Text className="text-[15px] font-extrabold text-ink">{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        className="min-h-14 rounded-2xl border-2 border-border bg-surface px-4 text-[17px] text-ink"
        style={[{ fontFamily: FONT.semibold }, style]}
        {...props}
      />
    </View>
  );
}

// ─── Surfaces ──────────────────────────────────────────────────────────────────

/** White card with a 2 pt border and a thicker bottom edge. */
export function Card({ children, onPress, className = "" }: { children: ReactNode; onPress?: () => void; className?: string }) {
  const base = `rounded-3xl border-2 border-b-4 border-border bg-card p-4 ${className}`;
  if (!onPress) return <View className={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} className={`${base} active:opacity-80`}>
      {children}
    </Pressable>
  );
}

export type Tone = "green" | "red" | "blue" | "amber" | "gold" | "purple" | "muted";

const TONE_BG: Record<Tone, string> = {
  green: "bg-primary-soft",
  red: "bg-red-soft",
  blue: "bg-blue-soft",
  amber: "bg-orange-soft",
  gold: "bg-gold-soft",
  purple: "bg-purple-soft",
  muted: "bg-surface",
};
const TONE_TEXT: Record<Tone, string> = {
  green: "text-primary-dark",
  red: "text-red-shadow",
  blue: "text-blue-dark",
  amber: "text-amber",
  gold: "text-amber",
  purple: "text-purple-shadow",
  muted: "text-muted",
};
export const TONE_COLOR: Record<Tone, string> = {
  green: colors.primary,
  red: colors.red,
  blue: colors.blue,
  amber: colors.orange,
  gold: colors.goldShadow,
  purple: colors.purple,
  muted: colors.muted,
};

export function IconTile({ icon, tone, size = 52 }: { icon: ReactNode; tone: Tone; size?: number }) {
  return (
    <View style={{ width: size, height: size }} className={`items-center justify-center rounded-2xl ${TONE_BG[tone]}`}>
      {icon}
    </View>
  );
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View className={`self-start rounded-xl px-3 py-1 ${TONE_BG[tone]}`}>
      <Text className={`text-[12px] font-black uppercase tracking-wide ${TONE_TEXT[tone]}`}>{label}</Text>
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
      <View className="flex-1 gap-0.5">
        <Text className="text-[16px] font-extrabold text-ink" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-[14px] text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ?? (onPress ? <ChevronRight color={colors.faint} size={22} strokeWidth={2.75} /> : null)}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-0.5 bg-border" />;
}

export function Notice({ tone = "blue", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <View className={`rounded-2xl px-4 py-3 ${TONE_BG[tone]}`}>
      <Text className={`text-[15px] font-bold leading-5 ${TONE_TEXT[tone]}`}>{children}</Text>
    </View>
  );
}

export function Stat({ value, label, light }: { value: ReactNode; label: string; light?: boolean }) {
  return (
    <View className="flex-1 gap-0.5">
      <Text className={`text-[24px] font-black ${light ? "text-white" : "text-ink"}`}>{value}</Text>
      <Text className={`text-[13px] font-bold ${light ? "text-white/80" : "text-muted"}`}>{label}</Text>
    </View>
  );
}

/** Thick, rounded, with a lighter highlight band — fills up on mount. */
export function ProgressBar({ value, light, color }: { value: number; light?: boolean; color?: string }) {
  const target = Math.max(0.05, Math.min(1, value));
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = withTiming(target, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [target, width]);
  const fill = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  const tint = color ?? (light ? colors.gold : colors.primary);
  return (
    <View className={`h-4 overflow-hidden rounded-full ${light ? "bg-white/25" : "bg-border"}`}>
      <Animated.View style={[{ height: "100%", borderRadius: 999, backgroundColor: tint }, fill]}>
        <View style={{ marginTop: 3, marginHorizontal: 8, height: 4, borderRadius: 999, backgroundColor: "#FFFFFF55" }} />
      </Animated.View>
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
  const progress = useSharedValue(0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(value, { duration, easing: Easing.out(Easing.cubic) });
  }, [value, duration, progress]);
  useAnimatedReaction(
    () => Math.round(progress.value),
    (n, prev) => {
      if (n !== prev) runOnJS(setShown)(n);
    },
  );
  return <Text className={className}>{format(shown)}</Text>;
}

// ─── People ────────────────────────────────────────────────────────────────────

const AVATAR_TONES: Tone[] = ["green", "blue", "gold", "red", "purple"];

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
    <View
      style={{ width: size, height: size, borderRadius: size / 2, borderBottomWidth: 3, borderColor: TONE_COLOR[tone] }}
      className={`items-center justify-center ${TONE_BG[tone]}`}
    >
      <Text className={`font-black ${TONE_TEXT[tone]}`} style={{ fontSize: size * 0.38 }}>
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
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -10 }} className="rounded-full border-2 border-card">
          <Avatar name={p.name} seed={p.id} size={34} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={{ marginLeft: -10 }} className="h-9 w-9 items-center justify-center rounded-full border-2 border-card bg-ink">
          <Text className="text-[12px] font-black text-white">+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

/** "1  Take a photo" — numbered form steps. */
export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl border-b-4 border-blue-shadow bg-blue">
          <Text className="text-[14px] font-black text-white">{n}</Text>
        </View>
        <Text className="text-[18px] font-black text-ink">{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Friendly "nothing here yet": a big 3D icon, a message, an optional action. */
export function EmptyState({ emoji, message, action }: { emoji: EmojiName; message: string; action?: ReactNode }) {
  return (
    <View className="items-center gap-3 rounded-3xl border-2 border-b-4 border-border bg-card px-6 py-6">
      <Emoji name={emoji} size={64} />
      <Text className="text-center text-[16px] leading-[23px] text-muted">{message}</Text>
      {action ? <View className="self-stretch">{action}</View> : null}
    </View>
  );
}
