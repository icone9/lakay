import Svg, { Path } from "react-native-svg";
import { colors } from "~/lib/theme";
import { Text } from "./text";
import { View } from "react-native";

/** A house (lakay) holding a leaf. Two shapes, one colour each — reads at 24 px. */
export function LogoMark({ size = 48, light }: { size?: number; light?: boolean }) {
  const house = light ? "#FFFFFF" : colors.primary;
  const leaf = light ? colors.primaryDark : "#FFFFFF";
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path d="M24 4.5 4.5 20.2c-.9.7-1.4 1.8-1.4 3V40a4 4 0 0 0 4 4h33.8a4 4 0 0 0 4-4V23.2c0-1.2-.5-2.3-1.4-3L24 4.5Z" fill={house} />
      <Path d="M17 35.5c0-9 6-14.5 15-15 .4 9-5 15.4-13.2 15.3l-1.8-.3Zm1.8.3c2.6-4.6 5.9-7.8 9.6-10" fill={leaf} stroke={leaf} strokeWidth={0.5} />
      <Path d="M18.8 35.8c2.6-4.6 5.9-7.8 9.6-10" stroke={house} strokeWidth={1.8} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export function Wordmark({ light }: { light?: boolean }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <LogoMark size={40} light={light} />
      <Text className={`text-[34px] font-extrabold tracking-tight ${light ? "text-white" : "text-primary-dark"}`}>Lakay</Text>
    </View>
  );
}
