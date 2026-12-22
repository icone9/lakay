export type LatLng = { lat: number; lng: number };
export type Bounds = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export type PinIcon = "trash" | "users" | "check" | "recycle" | "dot";

export type Pin = LatLng & {
  id: string;
  color: string;
  icon: PinIcon;
};

export type LakayMapProps = {
  center: LatLng;
  zoom?: number;
  pins?: Pin[];
  /** Highlighted pin (drawn larger, on top). */
  activeId?: string | null;
  /** The viewer's position, drawn as a blue dot. */
  me?: LatLng | null;
  /** Trash reports as a heatmap under the pins. */
  heatmap?: boolean;
  /** A commune (community id) outlined on the map, e.g. the viewer's own area. */
  outline?: string | null;
  /** False for small previews: no panning, zooming or tapping. */
  interactive?: boolean;
  onPinPress?: (id: string) => void;
  onMapPress?: () => void;
  /** Optional private address pin selection; does not publish a report. */
  onPointPress?: (point: LatLng) => void;
  onRegionChange?: (bounds: Bounds) => void;
  style?: object;
};

export type LakayMapHandle = {
  flyTo: (to: LatLng, zoom?: number) => void;
};

/** Messages the map page sends back. */
export type MapEvent =
  | { type: "ready" }
  | { type: "region"; bounds: Bounds }
  | { type: "pin"; id: string }
  | { type: "tap"; point?: LatLng };

/** Commands sent into the map page. */
export type MapCommand =
  | { type: "pins"; pins: Pin[]; activeId: string | null }
  | { type: "me"; me: LatLng | null }
  | { type: "flyTo"; to: LatLng; zoom?: number }
  | { type: "heatmap"; on: boolean }
  /** Rings as flat [lng, lat, lng, lat, …] arrays; none clears the outline. */
  | { type: "outline"; rings: number[][] };
