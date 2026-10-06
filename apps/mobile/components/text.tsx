import { Text as RNText, type TextProps } from "react-native";

/**
 * Plus Jakarta Sans, loaded at runtime (works in Expo Go). React Native picks a
 * custom font by family, not weight, so the usual `font-bold`-style classes are mapped
 * to the matching family here and removed — leaving them would make Android fake-bold
 * an already bold face.
 */
const FAMILY: Record<string, string> = {
  normal: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
  black: "PlusJakartaSans_800ExtraBold",
};

const WEIGHT = /(^|\s)font-(normal|medium|semibold|bold|extrabold|black)(?=\s|$)/;

export const FONT = FAMILY;

export function Text({ className = "", style, ...props }: TextProps & { className?: string }) {
  const weight = WEIGHT.exec(className)?.[2] ?? "normal";
  const rest = className.replace(WEIGHT, " ").trim();
  return <RNText className={rest} style={[{ fontFamily: FAMILY[weight] }, style]} {...props} />;
}
