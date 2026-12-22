import { communeOutline } from "@lakay/db/places";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { mapHtml } from "./html";
import type { LakayMapHandle, LakayMapProps, MapCommand, MapEvent } from "./types";

export type { Bounds, LakayMapHandle, Pin } from "./types";

/** Web preview: the same map page, in an iframe. */
export const LakayMap = forwardRef<LakayMapHandle, LakayMapProps>(function LakayMap(props, ref) {
  const { center, zoom = 15, pins = [], activeId = null, me = null, interactive = true, heatmap = false, outline = null, style } = props;
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => mapHtml({ center, zoom, interactive }), []);

  const post = useCallback((cmd: MapCommand) => {
    frame.current?.contentWindow?.postMessage({ lakayCmd: cmd }, "*");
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
  useEffect(() => {
    if (ready && !interactive) post({ type: "flyTo", to: center, zoom });
  }, [ready, interactive, center.lat, center.lng, zoom, post, center]);

  const handlers = useRef(props);
  handlers.current = props;
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow || typeof e.data?.lakayMap !== "string") return;
      const msg = JSON.parse(e.data.lakayMap) as MapEvent;
      if (msg.type === "ready") setReady(true);
      else if (msg.type === "region") handlers.current.onRegionChange?.(msg.bounds);
      else if (msg.type === "pin") handlers.current.onPinPress?.(msg.id);
      else if (msg.type === "tap") { handlers.current.onMapPress?.(); if (msg.point && Number.isFinite(msg.point.lat) && Number.isFinite(msg.point.lng)) handlers.current.onPointPress?.(msg.point); }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <View style={[{ overflow: "hidden", backgroundColor: "#E8ECE6" }, style]} pointerEvents={interactive ? "auto" : "none"}>
      <iframe ref={frame} srcDoc={html} title="map" style={{ border: 0, width: "100%", height: "100%" }} />
    </View>
  );
});
