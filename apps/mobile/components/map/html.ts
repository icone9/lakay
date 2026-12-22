import { MAPLIBRE_CSS, MAPLIBRE_JS } from "./maplibre.generated";
import type { LatLng } from "./types";

/**
 * Map style: OpenFreeMap "liberty" (OpenStreetMap data, vector tiles). Free, no API key,
 * no usage limits — https://openfreemap.org. To switch provider, change STYLE_URL only;
 * LAKAY_PAINT names its layers and is skipped where a layer is missing.
 */
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/** The base map in Lakay's colours: warm ground, soft green, clear water, quiet buildings. */
const LAKAY_PAINT: Record<string, Record<string, string>> = {
  background: { "background-color": "#F5F3EE" },
  park: { "fill-color": "#DCEFD0" },
  landcover_grass: { "fill-color": "#DCEFD0" },
  landcover_wood: { "fill-color": "#CFE8C0" },
  landuse_residential: { "fill-color": "#EEEAE2" },
  water: { "fill-color": "#BFE6F3" },
  waterway_river: { "line-color": "#9FD6EA" },
  waterway_other: { "line-color": "#9FD6EA" },
  building: { "fill-color": "#E7E2D8" },
};
/** Shops and minor places compete with our pins: hidden. */
const HIDDEN = ["poi_r20", "poi_r7"];

const ICONS: Record<string, string> = {
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  recycle:
    '<path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16-3 3 3 3"/><path d="M8.293 13.596 7.196 9.5 3.1 10.598"/><path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843"/><path d="m13.378 9.633 4.096 1.098 1.097-4.096"/>',
};

/**
 * One self-contained page: MapLibre (inside the app, never from a CDN) and our pins as map
 * layers, grouped when they crowd. It talks to React Native through
 * `ReactNativeWebView.postMessage` (native) or `parent.postMessage` (web iframe), and
 * receives commands through `window.lakay(cmd)`.
 */
export function mapHtml(opts: { center: LatLng; zoom: number; interactive: boolean }): string {
  const { center, zoom, interactive } = opts;
  return `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>${MAPLIBRE_CSS}</style>
<script>${MAPLIBRE_JS}</script>
<style>
  html, body, #map { margin: 0; height: 100%; background: #F5F3EE; }
  .maplibregl-ctrl-attrib { font: 10px system-ui, sans-serif; }
  .me { width: 18px; height: 18px; border-radius: 999px; background: #2563EB; border: 3px solid #fff;
        box-shadow: 0 0 0 6px rgba(37,99,235,.2); box-sizing: border-box; }
</style>
</head><body><div id="map"></div>
<script>
  var ICONS = ${JSON.stringify(ICONS)};
  var PAINT = ${JSON.stringify(LAKAY_PAINT)};
  var HIDDEN = ${JSON.stringify(HIDDEN)};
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

  var meMarker = null;
  var loaded = false;
  var queue = [];
  var empty = { type: "FeatureCollection", features: [] };

  function points(pins) {
    return { type: "FeatureCollection", features: pins.map(function (p) {
      return { type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] },
               properties: { id: p.id, color: p.color, icon: p.icon, trash: p.icon === "trash" ? 1 : 0 } };
    }) };
  }

  // White line icons, drawn once into the map's sprite.
  function addIcons() {
    Object.keys(ICONS).forEach(function (name) {
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + "</svg>";
      var img = new Image(48, 48);
      img.onload = function () { if (!map.hasImage(name)) map.addImage(name, img, { pixelRatio: 2 }); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }

  function lakayColours() {
    Object.keys(PAINT).forEach(function (id) {
      if (!map.getLayer(id)) return;
      Object.keys(PAINT[id]).forEach(function (prop) { map.setPaintProperty(id, prop, PAINT[id][prop]); });
    });
    HIDDEN.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
  }

  function addLayers() {
    map.addSource("outline", { type: "geojson", data: empty });
    map.addLayer({ id: "outline-fill", type: "fill", source: "outline", paint: { "fill-color": "#C6F135", "fill-opacity": 0.08 } });
    map.addLayer({ id: "outline-line", type: "line", source: "outline",
      paint: { "line-color": "#121412", "line-opacity": 0.55, "line-width": 2, "line-dasharray": [2, 1.5] } });

    // Trash reports only, never grouped: where there is the most of it.
    map.addSource("heat", { type: "geojson", data: empty });
    map.addLayer({ id: "heat", type: "heatmap", source: "heat", layout: { visibility: "none" }, paint: {
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 10, 26, 16, 64],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 16, 2.2],
      "heatmap-opacity": 0.85,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(255,201,77,0)", 0.25, "rgba(255,201,77,.55)", 0.55, "#FF8A1F", 0.85, "#F0443A", 1, "#B3261E"],
    } });

    map.addSource("pins", { type: "geojson", data: empty, cluster: true, clusterRadius: 44, clusterMaxZoom: 15,
      clusterProperties: { trash: ["+", ["get", "trash"]] } });
    // A group is red when most of it is trash, else ink.
    map.addLayer({ id: "clusters", type: "circle", source: "pins", filter: ["has", "point_count"], paint: {
      "circle-color": ["case", [">=", ["*", 2, ["get", "trash"]], ["get", "point_count"]], "#F0443A", "#121412"],
      "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 50, 28],
      "circle-stroke-width": 3, "circle-stroke-color": "#fff",
    } });
    map.addLayer({ id: "cluster-count", type: "symbol", source: "pins", filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 14,
                "text-allow-overlap": true },
      paint: { "text-color": "#fff" } });
    map.addLayer({ id: "pins", type: "circle", source: "pins", filter: ["!", ["has", "point_count"]], paint: {
      "circle-color": ["get", "color"], "circle-radius": 16, "circle-stroke-width": 3, "circle-stroke-color": "#fff",
    } });
    map.addLayer({ id: "pin-icons", type: "symbol", source: "pins", filter: ["!", ["has", "point_count"]],
      layout: { "icon-image": ["get", "icon"], "icon-size": 0.75, "icon-allow-overlap": true, "icon-ignore-placement": true } });

    // The chosen pin, apart so a group never hides it, larger and on top.
    map.addSource("active", { type: "geojson", data: empty });
    map.addLayer({ id: "active", type: "circle", source: "active", paint: {
      "circle-color": ["get", "color"], "circle-radius": 21, "circle-stroke-width": 4, "circle-stroke-color": "#fff",
    } });
    map.addLayer({ id: "active-icon", type: "symbol", source: "active",
      layout: { "icon-image": ["get", "icon"], "icon-size": 0.95, "icon-allow-overlap": true, "icon-ignore-placement": true } });
  }

  function emitRegion() {
    var b = map.getBounds();
    send({ type: "region", bounds: { minLat: b.getSouth(), maxLat: b.getNorth(), minLng: b.getWest(), maxLng: b.getEast() } });
  }

  function run(cmd) {
    if (cmd.type === "pins") {
      var others = cmd.pins.filter(function (p) { return p.id !== cmd.activeId; });
      var active = cmd.pins.filter(function (p) { return p.id === cmd.activeId; });
      map.getSource("pins").setData(points(others));
      map.getSource("active").setData(points(active));
      map.getSource("heat").setData(points(cmd.pins.filter(function (p) { return p.icon === "trash"; })));
    } else if (cmd.type === "me") {
      if (meMarker) { meMarker.remove(); meMarker = null; }
      if (cmd.me) {
        var el = document.createElement("div"); el.className = "me";
        meMarker = new maplibregl.Marker({ element: el }).setLngLat([cmd.me.lng, cmd.me.lat]).addTo(map);
      }
    } else if (cmd.type === "flyTo") {
      map.flyTo({ center: [cmd.to.lng, cmd.to.lat], zoom: cmd.zoom || map.getZoom(), duration: 500 });
    } else if (cmd.type === "heatmap") {
      // The heat shows best with the pins faded; they stay there to be tapped.
      map.setLayoutProperty("heat", "visibility", cmd.on ? "visible" : "none");
      var faded = cmd.on ? 0.3 : 1;
      ["clusters", "pins"].forEach(function (id) {
        map.setPaintProperty(id, "circle-opacity", faded);
        map.setPaintProperty(id, "circle-stroke-opacity", faded);
      });
      map.setPaintProperty("pin-icons", "icon-opacity", faded);
      map.setPaintProperty("cluster-count", "text-opacity", faded);
    } else if (cmd.type === "outline") {
      map.getSource("outline").setData(cmd.rings && cmd.rings.length ? { type: "Feature", properties: {},
        geometry: { type: "MultiPolygon", coordinates: cmd.rings.map(function (ring) {
          var c = []; for (var i = 0; i + 1 < ring.length; i += 2) c.push([ring[i], ring[i + 1]]); return [c];
        }) } } : empty);
    }
  }

  window.lakay = function (cmd) {
    if (typeof cmd === "string") cmd = JSON.parse(cmd);
    if (cmd.type === "flyTo" || cmd.type === "me" || loaded) run(cmd); else queue.push(cmd);
  };
  window.addEventListener("message", function (e) {
    if (e.data && e.data.lakayCmd) window.lakay(e.data.lakayCmd);
  });

  // What a finger touched: a little room around it, pins before groups.
  function touched(point) {
    var box = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
    var layers = ["active", "active-icon", "pins", "pin-icons", "clusters", "cluster-count"];
    return map.queryRenderedFeatures(box, { layers: layers.filter(function (id) { return map.getLayer(id); }) });
  }

  map.on("moveend", emitRegion);
  map.on("click", function (e) {
    var hits = loaded ? touched(e.point) : [];
    var pin = hits.find(function (f) { return f.properties && f.properties.id; });
    if (pin) { send({ type: "pin", id: pin.properties.id }); return; }
    var group = hits.find(function (f) { return f.properties && f.properties.cluster_id !== undefined; });
    if (group) {
      map.getSource("pins").getClusterExpansionZoom(group.properties.cluster_id).then(function (z) {
        map.easeTo({ center: group.geometry.coordinates, zoom: Math.min(z, 17), duration: 400 });
      });
      return;
    }
    send({ type: "tap", point: { lat: e.lngLat.lat, lng: e.lngLat.lng } });
  });
  map.on("load", function () {
    lakayColours();
    addIcons();
    addLayers();
    loaded = true;
    queue.splice(0).forEach(run);
    send({ type: "ready" });
    emitRegion();
  });
</script>
</body></html>`;
}
