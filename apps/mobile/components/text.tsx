import { Text as RNText, type TextProps } from "react-native";

/**
 * Two faces, loaded at runtime (works in Expo Go):
 * - `font-display` — Bricolage Grotesque ExtraBold, for headlines and big numbers.
 * - everything else — Plus Jakarta Sans, mapped from the usual weight classes.
 *
 * React Native picks a custom font by family, not weight, so the weight classes are
 * turned into the matching family here and removed — leaving them would make Android
 * fake-bold an already bold face.
 */
const FAMILY: Record<string, string> = {
  normal: "PlusJakartaSans_500Medium",
  medium: "PlusJakartaSans_600SemiBold",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
  black: "PlusJakartaSans_800ExtraBold",
  display: "BricolageGrotesque_800ExtraBold",
};

const WEIGHT = /(^|\s)font-(normal|medium|semibold|bold|extrabold|black|display)(?=\s|$)/g;

export const FONT = FAMILY;

export function Text({ className = "", style, ...props }: TextProps & { className?: string }) {
  const matches = [...className.matchAll(WEIGHT)].map((m) => m[2]!);
  const weight = matches.includes("display") ? "display" : (matches[0] ?? "normal");
  const rest = className.replace(WEIGHT, " ").replace(/\s+/g, " ").trim();
  return <RNText className={rest} style={[{ fontFamily: FAMILY[weight] }, style]} {...props} />;
}
