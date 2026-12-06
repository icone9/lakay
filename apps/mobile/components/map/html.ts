import type { LatLng } from "./types";

/**
 * Map style: OpenFreeMap "liberty" (OpenStreetMap data, vector tiles). Free, no API key,
 * no usage limits — https://openfreemap.org. To switch provider, change STYLE_URL only.
 */
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5";

const ICONS: Record<string, string> = {
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  recycle:
    '<path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16-3 3 3 3"/><path d="M8.293 13.596 7.196 9.5 3.1 10.598"/><path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843"/><path d="m13.378 9.633 4.096 1.098 1.097-4.096"/>',
  dot: "",
};

/**
 * One self-contained page: MapLibre + our pins. It talks to React Native through
 * `ReactNativeWebView.postMessage` (native) or `parent.postMessage` (web iframe), and
 * receives commands through `window.lakay(cmd)`.
 */
export function mapHtml(opts: { center: LatLng; zoom: number; interactive: boolean }): string {
  const { center, zoom, interactive } = opts;
  return `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="${MAPLIBRE}/dist/maplibre-gl.css" />
<script src="${MAPLIBRE}/dist/maplibre-gl.js"></script>
<style>
  html, body, #map { margin: 0; height: 100%; background: #E8ECE6; }
  .maplibregl-ctrl-attrib { font: 10px system-ui, sans-serif; }
  .pin { display: flex; align-items: center; justify-content: center; border-radius: 999px; cursor: pointer;
         border: 3px solid #fff; box-shadow: 0 2px 8px rgba(14,26,19,.25); box-sizing: border-box; }
  .pin svg { width: 55%; height: 55%; fill: none; stroke: #fff; stroke-width: 2.5;
             stroke-linecap: round; stroke-linejoin: round; }
  .me { width: 18px; height: 18px; border-radius: 999px; background: #2563EB; border: 3px solid #fff;
        box-shadow: 0 0 0 6px rgba(37,99,235,.2); box-sizing: border-box; }
</style>
</head><body><div id="map"></div>
<script>
  var ICONS = ${JSON.stringify(ICONS)};
  function send(msg) {
    var s = JSON.stringify(msg);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
    else if (window.parent !== window) window.parent.postMessage({ lakayMap: s }, "*");
  }
  var interactive = ${interactive ? "true" : "false"};
  var map = new maplibregl.Map({
    container: "map",
    style: ${JSON.stringify(STYLE_URL)},
    center: [${center.lng}, ${center.lat}],
    zoom: ${zoom},
    interactive: interactive,
    attributionControl: { compact: true },
    pitchWithRotate: false,
  });
  if (interactive) { map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); }

  var markers = [];
  var meMarker = null;

  function pinElement(p, active) {
    var size = active ? 42 : 32;
    var el = document.createElement("div");
    el.className = "pin";
    el.style.width = size + "px";
    el.style.height = size + "px";
    el.style.background = p.color;
    if (ICONS[p.icon]) el.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[p.icon] + "</svg>";
    if (interactive) el.addEventListener("click", function (e) { e.stopPropagation(); send({ type: "pin", id: p.id }); });
    return el;
  }

  function emitRegion() {
    var b = map.getBounds();
    send({ type: "region", bounds: { minLat: b.getSouth(), maxLat: b.getNorth(), minLng: b.getWest(), maxLng: b.getEast() } });
  }

  window.lakay = function (cmd) {
    if (typeof cmd === "string") cmd = JSON.parse(cmd);
    if (cmd.type === "pins") {
      markers.forEach(function (m) { m.remove(); });
      // Active pin last, so it's drawn on top.
      var sorted = cmd.pins.slice().sort(function (a, b) { return (a.id === cmd.activeId) - (b.id === cmd.activeId); });
      markers = sorted.map(function (p) {
        return new maplibregl.Marker({ element: pinElement(p, p.id === cmd.activeId) }).setLngLat([p.lng, p.lat]).addTo(map);
      });
    } else if (cmd.type === "me") {
      if (meMarker) { meMarker.remove(); meMarker = null; }
      if (cmd.me) {
        var el = document.createElement("div"); el.className = "me";
        meMarker = new maplibregl.Marker({ element: el }).setLngLat([cmd.me.lng, cmd.me.lat]).addTo(map);
      }
    } else if (cmd.type === "flyTo") {
      map.flyTo({ center: [cmd.to.lng, cmd.to.lat], zoom: cmd.zoom || map.getZoom(), duration: 500 });
    }
  };
  window.addEventListener("message", function (e) {
    if (e.data && e.data.lakayCmd) window.lakay(e.data.lakayCmd);
  });

  map.on("moveend", emitRegion);
  map.on("click", function (e) { send({ type: "tap", point: { lat: e.lngLat.lat, lng: e.lngLat.lng } }); });
  map.on("load", function () { send({ type: "ready" }); emitRegion(); });
</script>
</body></html>`;
}
