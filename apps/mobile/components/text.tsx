import { Text as RNText, type TextProps } from "react-native";

/**
 * Nunito: round, chunky, friendly — the Duolingo-ish voice of the app. Loaded at runtime
 * (works in Expo Go). React Native picks a custom font by family, not weight, so the
 * usual `font-bold`-style classes map to the matching family here and are removed —
 * leaving them would make Android fake-bold an already bold face.
 *
 * Body text sits at 600: on white, Nunito's lighter weights read thin outdoors.
 */
const FAMILY: Record<string, string> = {
  normal: "Nunito_600SemiBold",
  medium: "Nunito_700Bold",
  semibold: "Nunito_700Bold",
  bold: "Nunito_800ExtraBold",
  extrabold: "Nunito_900Black",
  black: "Nunito_900Black",
};

const WEIGHT = /(^|\s)font-(normal|medium|semibold|bold|extrabold|black)(?=\s|$)/;

export const FONT = FAMILY;

export function Text({ className = "", style, ...props }: TextProps & { className?: string }) {
  const weight = WEIGHT.exec(className)?.[2] ?? "normal";
  const rest = className.replace(WEIGHT, " ").trim();
  return <RNText className={rest} style={[{ fontFamily: FAMILY[weight] }, style]} {...props} />;
}
