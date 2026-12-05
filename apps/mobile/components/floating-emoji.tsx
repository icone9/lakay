import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, cancelAnimation, useReducedMotion, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { Emoji, type EmojiName } from "./emoji";

type Item = { name: EmojiName; x: number; y: number; size: number; tilt: number };

/** The welcome hero: the app's world as 3D objects, each bobbing on its own rhythm. */
const ITEMS: Item[] = [
  { name: "broom", x: 8, y: 14, size: 78, tilt: -12 },
  { name: "recyclingSymbol", x: 62, y: 6, size: 70, tilt: 10 },
  { name: "seedling", x: 40, y: 40, size: 84, tilt: 0 },
  { name: "trophy", x: 76, y: 46, size: 64, tilt: 8 },
  { name: "camera", x: 6, y: 58, size: 60, tilt: -8 },
  { name: "sparkles", x: 30, y: 4, size: 40, tilt: 0 },
  { name: "house", x: 66, y: 76, size: 50, tilt: 6 },
];

function Floating({ item, index, scale }: { item: Item; index: number; scale: number }) {
  const reducedMotion = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = reducedMotion ? 0.5 : withDelay(index * 180, withRepeat(withTiming(1, { duration: 1800 + index * 260, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(t);
  }, [index, t, reducedMotion]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: (-8 + t.value * 16) * scale }, { rotate: `${item.tilt + (t.value - 0.5) * 8}deg` }],
  }));
  return (
    <Animated.View style={[{ position: "absolute", left: `${item.x}%`, top: `${item.y}%` }, style]}>
      <Emoji name={item.name} size={item.size * scale} />
    </Animated.View>
  );
}

export function FloatingEmoji({ scale = 1 }: { scale?: number }) {
  return (
    <View style={{ flex: 1 }} pointerEvents="none">
      {ITEMS.map((item, i) => (
        <Floating key={item.name} item={item} index={i} scale={scale} />
      ))}
    </View>
  );
}
