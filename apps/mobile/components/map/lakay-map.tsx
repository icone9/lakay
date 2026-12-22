import { communeOutline } from "@lakay/db/places";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { mapHtml } from "./html";
import type { LakayMapHandle, LakayMapProps, MapCommand, MapEvent } from "./types";

export type { Bounds, LakayMapHandle, Pin } from "./types";

/**
 * The app's map: MapLibre + OpenStreetMap (OpenFreeMap) in a WebView. Chosen over
 * react-native-maps because it needs no Google Maps API key, behaves the same on
 * Android, iOS, Expo Go and the web preview, and our needs are simple (pins, taps,
 * the visible area).
 */
export const LakayMap = forwardRef<LakayMapHandle, LakayMapProps>(function LakayMap(props, ref) {
  const { center, zoom = 15, pins = [], activeId = null, me = null, interactive = true, heatmap = false, outline = null, style } = props;
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);

  // The page is built once; later changes travel as commands, so the map never reloads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => mapHtml({ center, zoom, interactive }), []);

  const post = useCallback((cmd: MapCommand) => {
    web.current?.injectJavaScript(`window.lakay && window.lakay(${JSON.stringify(JSON.stringify(cmd))}); true;`);
  }, []);

  // A flyTo that arrives before the map has loaded (GPS is often faster) waits for it.
  const pendingFly = useRef<MapCommand | null>(null);
  const readyRef = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      flyTo: (to, z) => {
        const cmd: MapCommand = { type: "flyTo", to, zoom: z };
        if (readyRef.current) post(cmd);
        else pendingFly.current = cmd;
      },
    }),
    [post],
  );
  useEffect(() => {
    readyRef.current = ready;
    if (ready && pendingFly.current) {
      post(pendingFly.current);
      pendingFly.current = null;
    }
  }, [ready, post]);

  useEffect(() => {
    if (ready) post({ type: "pins", pins, activeId });
  }, [ready, pins, activeId, post]);
  useEffect(() => {
    if (ready) post({ type: "me", me });
  }, [ready, me, post]);
  useEffect(() => {
    if (ready) post({ type: "heatmap", on: heatmap });
  }, [ready, heatmap, post]);
  useEffect(() => {
    if (ready) post({ type: "outline", rings: communeOutline(outline) });
  }, [ready, outline, post]);

  // Previews follow their centre (e.g. once GPS arrives on the "new cleanup" form).
  useEffect(() => {
    if (ready && !interactive) post({ type: "flyTo", to: center, zoom });
  }, [ready, interactive, center.lat, center.lng, zoom, post, center]);

  function onMessage(e: WebViewMessageEvent) {
    let msg: MapEvent;
    try {
      msg = JSON.parse(e.nativeEvent.data) as MapEvent;
    } catch {
      return;
    }
    if (msg.type === "ready") setReady(true);
    else if (msg.type === "region") props.onRegionChange?.(msg.bounds);
    else if (msg.type === "pin") props.onPinPress?.(msg.id);
    else if (msg.type === "tap") { props.onMapPress?.(); if (msg.point && Number.isFinite(msg.point.lat) && Number.isFinite(msg.point.lng)) props.onPointPress?.(msg.point); }
  }

  return (
    <View style={[{ overflow: "hidden", backgroundColor: "#E8ECE6" }, style]} pointerEvents={interactive ? "auto" : "none"}>
      <WebView<object>
        ref={web}
        source={{ html, baseUrl: "https://lakay.app/" }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        style={{ flex: 1, backgroundColor: "transparent" }}
      />
    </View>
  );
});
