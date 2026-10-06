import { router } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  ScrollView,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "~/lib/theme";
import { FONT, Text } from "./text";

export { Text };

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
        <SafeAreaView edges={["bottom"]} className="border-t border-border bg-card">
          <View className="gap-2 px-5 pb-2 pt-3">{footer}</View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

/** Back button, optional centred title, optional right-hand action. */
export function Header({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View className="h-11 flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}
        className="h-11 w-11 items-center justify-center rounded-full bg-card active:opacity-70"
      >
        <ChevronLeft color={colors.ink} size={24} />
      </Pressable>
      {title ? <Text className="text-[17px] font-bold text-ink">{title}</Text> : null}
      <View className="min-w-11 items-end">{right}</View>
    </View>
  );
}

// ─── Type ──────────────────────────────────────────────────────────────────────

export function Title({ children }: { children: ReactNode }) {
  return <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">{children}</Text>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-ink">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Body({ children, muted, center }: { children: ReactNode; muted?: boolean; center?: boolean }) {
  return (
    <Text className={`text-[15px] leading-[22px] ${muted ? "text-muted" : "text-ink"} ${center ? "text-center" : ""}`}>
      {children}
    </Text>
  );
}

// ─── Controls ──────────────────────────────────────────────────────────────────

type Variant = "primary" | "secondary" | "danger" | "ghost" | "light";

const BUTTON: Record<Variant, { box: string; text: string; spinner: string }> = {
  primary: { box: "bg-primary", text: "text-white", spinner: "#fff" },
  secondary: { box: "bg-card border border-border", text: "text-ink", spinner: colors.ink },
  danger: { box: "bg-red-soft", text: "text-red", spinner: colors.red },
  ghost: { box: "bg-transparent", text: "text-primary", spinner: colors.primary },
  light: { box: "bg-white", text: "text-primary-dark", spinner: colors.primaryDark },
};

/** 56 pt tall: big enough for gloves, glare and one hand. */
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
  const style = BUTTON[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      className={`flex-row items-center justify-center gap-2 rounded-2xl active:scale-[0.98] active:opacity-90 ${small ? "h-11 px-4" : "h-14 px-5"} ${style.box} ${inactive ? "opacity-40" : ""}`}
    >
      {loading ? <ActivityIndicator color={style.spinner} /> : icon}
      <Text className={`${small ? "text-[15px]" : "text-base"} font-bold ${style.text}`}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`h-10 flex-row items-center gap-1.5 rounded-full border px-4 active:opacity-80 ${selected ? "border-ink bg-ink" : "border-border bg-card"}`}
    >
      {icon}
      <Text className={`text-[14px] font-semibold ${selected ? "text-white" : "text-ink"}`}>{label}</Text>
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
    <View className="flex-row rounded-2xl bg-border/70 p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            className={`h-10 flex-1 items-center justify-center rounded-xl ${selected ? "bg-card shadow-sm" : ""}`}
          >
            <Text className={`text-[14px] ${selected ? "font-bold text-ink" : "font-semibold text-muted"}`}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View className="gap-2">
      {label ? <Text className="text-[14px] font-semibold text-muted">{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        className="min-h-14 rounded-2xl border border-border bg-card px-4 text-base text-ink"
        style={[{ fontFamily: FONT.medium }, style]}
        {...props}
      />
    </View>
  );
}

// ─── Surfaces ──────────────────────────────────────────────────────────────────

export function Card({ children, onPress, className = "" }: { children: ReactNode; onPress?: () => void; className?: string }) {
  const base = `rounded-3xl bg-card p-4 ${className}`;
  if (!onPress) return <View className={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} className={`${base} active:opacity-80`}>
      {children}
    </Pressable>
  );
}

export type Tone = "green" | "red" | "blue" | "amber" | "gold" | "muted";

const TONE_BG: Record<Tone, string> = {
  green: "bg-primary-soft",
  red: "bg-red-soft",
  blue: "bg-blue-soft",
  amber: "bg-amber-soft",
  gold: "bg-gold-soft",
  muted: "bg-border",
};
const TONE_TEXT: Record<Tone, string> = {
  green: "text-primary-dark",
  red: "text-red",
  blue: "text-blue",
  amber: "text-amber",
  gold: "text-amber",
  muted: "text-muted",
};
export const TONE_COLOR: Record<Tone, string> = {
  green: colors.primary,
  red: colors.red,
  blue: colors.blue,
  amber: colors.amber,
  gold: colors.amber,
  muted: colors.muted,
};

export function IconTile({ icon, tone, size = 48 }: { icon: ReactNode; tone: Tone; size?: number }) {
  return (
    <View style={{ width: size, height: size }} className={`items-center justify-center rounded-2xl ${TONE_BG[tone]}`}>
      {icon}
    </View>
  );
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${TONE_BG[tone]}`}>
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
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      className="flex-row items-center gap-3 py-3 active:opacity-70"
    >
      {icon}
      <View className="flex-1 gap-0.5">
        <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-[13px] text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ?? (onPress ? <ChevronRight color={colors.faint} size={20} /> : null)}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-px bg-border" />;
}

export function Notice({ tone = "blue", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <View className={`rounded-2xl px-4 py-3 ${TONE_BG[tone]}`}>
      <Text className={`text-[14px] font-medium leading-5 ${TONE_TEXT[tone]}`}>{children}</Text>
    </View>
  );
}

export function Stat({ value, label, light }: { value: ReactNode; label: string; light?: boolean }) {
  return (
    <View className="flex-1 gap-0.5">
      <Text className={`text-[22px] font-extrabold ${light ? "text-white" : "text-ink"}`}>{value}</Text>
      <Text className={`text-[12px] font-semibold ${light ? "text-white/70" : "text-muted"}`}>{label}</Text>
    </View>
  );
}

export function ProgressBar({ value, light }: { value: number; light?: boolean }) {
  const pct = Math.max(0.04, Math.min(1, value)) * 100;
  return (
    <View className={`h-2.5 overflow-hidden rounded-full ${light ? "bg-white/20" : "bg-primary-soft"}`}>
      <View className={`h-full rounded-full ${light ? "bg-gold" : "bg-primary"}`} style={{ width: `${pct}%` }} />
    </View>
  );
}

// ─── People ────────────────────────────────────────────────────────────────────

const AVATAR_TONES: Tone[] = ["green", "blue", "amber", "red", "gold"];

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
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className={`items-center justify-center border-2 border-card ${TONE_BG[tone]}`}
    >
      <Text className={`font-extrabold ${TONE_TEXT[tone]}`} style={{ fontSize: size * 0.38 }}>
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
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -10 }}>
          <Avatar name={p.name} seed={p.id} size={36} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={{ marginLeft: -10 }} className="h-9 w-9 items-center justify-center rounded-full border-2 border-card bg-ink">
          <Text className="text-[12px] font-bold text-white">+{extra}</Text>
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
        <View className="h-7 w-7 items-center justify-center rounded-full bg-ink">
          <Text className="text-[13px] font-bold text-white">{n}</Text>
        </View>
        <Text className="text-[16px] font-bold text-ink">{title}</Text>
      </View>
      {children}
    </View>
  );
}
