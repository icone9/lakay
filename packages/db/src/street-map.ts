/**
 * The street map's look, shared by the app's map page and the website: OpenFreeMap
 * "liberty" (OpenStreetMap data, vector tiles; free, no API key, no usage limits —
 * https://openfreemap.org) in Lakay's colours. To switch provider, change STYLE_URL;
 * LAKAY_PAINT names its layers and is skipped where a layer is missing.
 */
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/** Warm ground, soft green, clear water, quiet buildings. */
export const LAKAY_PAINT: Record<string, Record<string, string>> = {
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
export const HIDDEN_LAYERS = ["poi_r20", "poi_r7"];

/** Pin icons: white line drawings (Lucide shapes) on a coloured disc. */
export const PIN_ICONS = {
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  recycle:
    '<path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16-3 3 3 3"/><path d="M8.293 13.596 7.196 9.5 3.1 10.598"/><path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843"/><path d="m13.378 9.633 4.096 1.098 1.097-4.096"/>',
} as const;
export type PinIconName = keyof typeof PIN_ICONS;

/** An icon as an SVG image, 48 px, for map.addImage at pixel ratio 2. */
export const pinIconSvg = (name: PinIconName) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${PIN_ICONS[name]}</svg>`;
