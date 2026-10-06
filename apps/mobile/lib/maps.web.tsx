import { forwardRef, type ReactNode, useImperativeHandle } from "react";
import { View } from "react-native";

/**
 * Web stand-in for react-native-maps, which has no web build. Lets the app run in a
 * browser for quick design previews; the real map only exists on a phone.
 */
const MapView = forwardRef<unknown, { style?: object; children?: ReactNode }>(function MapView({ style, children }, ref) {
  useImperativeHandle(ref, () => ({ animateToRegion: () => undefined }));
  return (
    <View
      style={[
        style,
        {
          backgroundColor: "#E8ECE6",
          backgroundImage:
            "linear-gradient(#DDE3DB 1px, transparent 1px), linear-gradient(90deg, #DDE3DB 1px, transparent 1px)",
          backgroundSize: "36px 36px",
        } as object,
      ]}
    >
      <View style={{ position: "absolute", left: "45%", top: "40%" }}>{children}</View>
    </View>
  );
});

export function Marker({ children }: { children?: ReactNode }) {
  return <>{children ?? null}</>;
}

export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
export default MapView;
