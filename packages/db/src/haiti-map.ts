import { COMMUNE_SHAPES } from "./commune-shapes";
import { COMMUNITIES, DEPARTMENTS, type Department } from "./communities";

/**
 * The map of Haiti drawn by us, for the app and the website: communes and departments as
 * shapes to colour and tap, with no map service, so it works offline. Built at load from
 * the commune outlines we already keep (`commune-shapes.ts`).
 *
 * Coordinates here are those of the drawing (`MAP_WIDTH` x `MAP_HEIGHT`), never latitude
 * and longitude. Zoom and name placement follow KMarkets' Haiti map.
 */
export const MAP_CREDIT = "Fwontyè: geoBoundaries / FEWS NET, CC BY 3.0 IGO";

export type Point = [number, number];

export type MapShape = {
  /** A commune's slug (its community id), or a department's name. */
  id: string;
  name: string;
  department: Department;
  /** SVG path, one closed part per island. */
  d: string;
  parts: Point[][];
  /** Middle of its largest part: where a pin goes. */
  x: number;
  y: number;
  /** Longest side of its largest part. */
  size: number;
  /** left, top, right, bottom, around every part. */
  box: [number, number, number, number];
};

export type DepartmentShape = Omit<MapShape, "d" | "parts"> & {
  /** Its outline as open lines (a stroke, not a fill): fill its communes instead. */
  border: string;
  communes: MapShape[];
};

const PAD = 4;
export const MAP_WIDTH = 350;

// Equirectangular, longitude shrunk for Haiti's latitude: right enough at this size.
let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
for (const rings of Object.values(COMMUNE_SHAPES))
  for (const ring of rings)
    for (let i = 0; i < ring.length; i += 2) {
      minLng = Math.min(minLng, ring[i]!);
      maxLng = Math.max(maxLng, ring[i]!);
      minLat = Math.min(minLat, ring[i + 1]!);
      maxLat = Math.max(maxLat, ring[i + 1]!);
    }
const K = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
const UNIT = (MAP_WIDTH - PAD * 2) / ((maxLng - minLng) * K);
export const MAP_HEIGHT = Math.ceil((maxLat - minLat) * UNIT + PAD * 2);

const round = (n: number) => Math.round(n * 10) / 10;

/** Where a latitude and longitude falls on the drawing. */
export function project(lat: number, lng: number): { x: number; y: number } {
  return { x: round(PAD + (lng - minLng) * K * UNIT), y: round(PAD + (maxLat - lat) * UNIT) };
}

function area(part: Point[]): number {
  let a = 0;
  for (let i = 0, j = part.length - 1; i < part.length; j = i++) a += part[j]![0] * part[i]![1] - part[i]![0] * part[j]![1];
  return a / 2;
}

function centroid(part: Point[]): Point {
  const a = area(part);
  if (!a) return part[0]!;
  let cx = 0, cy = 0;
  for (let i = 0, j = part.length - 1; i < part.length; j = i++) {
    const f = part[j]![0] * part[i]![1] - part[i]![0] * part[j]![1];
    cx += (part[j]![0] + part[i]![0]) * f;
    cy += (part[j]![1] + part[i]![1]) * f;
  }
  return [round(cx / (6 * a)), round(cy / (6 * a))];
}

function boxOf(parts: Point[][]): [number, number, number, number] {
  const xs = parts.flat().map((p) => p[0]);
  const ys = parts.flat().map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const sideOf = ([l, t, r, b]: [number, number, number, number]) => Math.max(r - l, b - t);

const pathOf = (parts: Point[][]) => parts.map((p) => "M" + p.map(([x, y]) => `${x} ${y}`).join("L") + "Z").join("");

/** Every commune, in the order of `COMMUNITIES`. */
export const communeShapes: MapShape[] = COMMUNITIES.map((c) => {
  const parts = (COMMUNE_SHAPES[c.slug] ?? []).map((ring) => {
    const part: Point[] = [];
    // Rings repeat their first point last; a closed path does not need it.
    for (let i = 0; i < ring.length - 2; i += 2) {
      const { x, y } = project(ring[i + 1]!, ring[i]!);
      const last = part[part.length - 1];
      if (!last || last[0] !== x || last[1] !== y) part.push([x, y]);
    }
    return part;
  });
  const largest = [...parts].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0]!;
  const [x, y] = centroid(largest);
  return {
    id: c.slug,
    name: c.name,
    department: c.department,
    d: pathOf(parts),
    parts,
    x,
    y,
    size: round(sideOf(boxOf([largest]))),
    box: boxOf(parts),
  };
});

export const communeShape = (slug: string | null | undefined): MapShape | undefined =>
  slug ? communeShapes.find((s) => s.id === slug) : undefined;

/**
 * A department's border: the edges of its communes that no other commune of the same
 * department shares. Neighbouring outlines share their points exactly, as they come from
 * one topology.
 */
/** In units of the drawing, about 600 m. */
const NEAR = 0.8;

function borderOf(department: Department): string {
  const edgeKey = (a: number[], b: number[]) => {
    const p = `${a[0]},${a[1]}`, q = `${b[0]},${b[1]}`;
    return p < q ? `${p}|${q}` : `${q}|${p}`;
  };
  const rings = COMMUNITIES.filter((c) => c.department === department).flatMap((c) => COMMUNE_SHAPES[c.slug] ?? []);
  const count = new Map<string, number>();
  const each = (ring: number[], fn: (a: number[], b: number[]) => void) => {
    for (let i = 0; i + 3 < ring.length; i += 2) fn([ring[i]!, ring[i + 1]!], [ring[i + 2]!, ring[i + 3]!]);
  };
  for (const ring of rings) each(ring, (a, b) => count.set(edgeKey(a, b), (count.get(edgeKey(a, b)) ?? 0) + 1));
  // The simplified outlines do not always meet exactly: an edge that runs along (or inside)
  // another commune of the department is inside the department too.
  const own = communeShapes.filter((s) => s.department === department);
  const nearOther = (self: number[], x: number, y: number) =>
    own.some(
      (s) =>
        !(COMMUNE_SHAPES[s.id] ?? []).includes(self) &&
        x >= s.box[0] - NEAR && x <= s.box[2] + NEAR && y >= s.box[1] - NEAR && y <= s.box[3] + NEAR &&
        s.parts.some((part) => inside(part, x, y) || distanceToEdge(part, x, y) < NEAR),
    );
  let d = "";
  for (const ring of rings) {
    let open = false;
    each(ring, (a, b) => {
      const p = project(a[1]!, a[0]!), q = project(b[1]!, b[0]!);
      const mid = [(p.x + q.x) / 2, (p.y + q.y) / 2] as const;
      if (count.get(edgeKey(a, b))! > 1 || nearOther(ring, mid[0], mid[1])) {
        open = false;
        return;
      }
      d += open ? `L${q.x} ${q.y}` : `M${p.x} ${p.y}L${q.x} ${q.y}`;
      open = true;
    });
  }
  return d;
}

export const departmentShapes: DepartmentShape[] = DEPARTMENTS.map((name) => {
  const communes = communeShapes.filter((s) => s.department === name);
  const parts = communes.flatMap((s) => s.parts);
  // Its pin: the middle of its largest commune's box would wander; the box of the mainland does better.
  const mainland = communes.filter((s) => s.size > 5).flatMap((s) => s.parts);
  const [l, t, r, b] = boxOf(mainland.length ? mainland : parts);
  const box = boxOf(parts);
  return {
    id: name,
    name,
    department: name,
    border: borderOf(name),
    communes,
    x: round((l + r) / 2),
    y: round((t + b) / 2),
    size: round(sideOf(box)),
    box,
  };
});

export const departmentShape = (name: string | null | undefined): DepartmentShape | undefined =>
  name ? departmentShapes.find((s) => s.name === name) : undefined;

/** Move by `x`, `y`, then scale. */
export type MapView = { scale: number; x: number; y: number };

/** What can be seen, in units: at least the drawing, more where the page has more room. */
export type MapFrame = { width: number; height: number };
export const MAP_FRAME: MapFrame = { width: MAP_WIDTH, height: MAP_HEIGHT };

/** The frame of a box `width` x `height` pixels: the drawing, widened or heightened to its shape. */
export function frameFor(width: number, height: number): MapFrame {
  if (!width || !height) return MAP_FRAME;
  return width / height > MAP_WIDTH / MAP_HEIGHT
    ? { width: (MAP_HEIGHT * width) / height, height: MAP_HEIGHT }
    : { width: MAP_WIDTH, height: (MAP_WIDTH * height) / width };
}

/** The whole country, in the middle of the frame. */
export const wholeMap = (frame: MapFrame = MAP_FRAME): MapView => ({
  scale: 1,
  x: (frame.width - MAP_WIDTH) / 2,
  y: (frame.height - MAP_HEIGHT) / 2,
});

/** A zoomed map leaves this much free at the top, for the button that zooms back out. */
const TOP_ROOM = 44;
/** Smaller than this on screen and nobody can touch it, or see which one is lit. */
const SMALLEST_SEEN = 36;

/**
 * The department filling the frame. With a commune too, closer still when it would be a
 * speck: Delmas is a few units wide, where the whole of Lwès is a hundred and more.
 */
export function mapView(
  department: DepartmentShape | null | undefined,
  commune: MapShape | null | undefined,
  frame: MapFrame = MAP_FRAME,
  { topRoom = TOP_ROOM }: { topRoom?: number } = {},
): MapView {
  if (!department) return wholeMap(frame);
  const [left, top, right, bottom] = department.box;
  let scale = Math.min((frame.width - 28) / (right - left), (frame.height - topRoom - 20) / (bottom - top), 4.5);
  let cx = (left + right) / 2;
  let cy = (top + bottom) / 2;
  if (commune && commune.size * scale < SMALLEST_SEEN) {
    scale = Math.min(60 / commune.size, 14);
    cx = commune.x;
    cy = commune.y;
  }
  return { scale, x: frame.width / 2 - cx * scale, y: (frame.height + topRoom / 1.6) / 2 - cy * scale };
}

/** Where a point of the drawing lands in this view. */
export function inView(view: MapView, point: { x: number; y: number }): { x: number; y: number } {
  return { x: point.x * view.scale + view.x, y: point.y * view.scale + view.y };
}

/** The SVG transform of a view. */
export const transformOf = (view: MapView) => `translate(${view.x} ${view.y}) scale(${view.scale})`;

function inside(part: Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = part.length - 1; i < part.length; j = i++) {
    const [xi, yi] = part[i]!;
    const [xj, yj] = part[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function distanceToEdge(part: Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = part.length - 1; i < part.length; j = i++) {
    const [ax, ay] = part[j]!;
    const [bx, by] = part[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/**
 * The commune touched at `x`, `y` on the screen of `view`: the one under the finger, else
 * the nearest within `slack` pixels, because a coast or a small island is easy to miss.
 * Null in the sea.
 */
export function placeAt(
  shapes: readonly MapShape[],
  view: MapView,
  x: number,
  y: number,
  slack = 12,
): MapShape | null {
  const px = (x - view.x) / view.scale;
  const py = (y - view.y) / view.scale;
  let nearest: { shape: MapShape; away: number } | null = null;
  for (const shape of shapes) {
    for (const part of shape.parts) {
      if (inside(part, px, py)) return shape;
      const away = distanceToEdge(part, px, py);
      if (away * view.scale <= slack && (!nearest || away < nearest.away)) nearest = { shape, away };
    }
  }
  return nearest?.shape ?? null;
}

/** A part of the map names must leave free: a button, a pin. */
export type MapBox = { left: number; top: number; right: number; bottom: number };

export type PlaceLabel = {
  shape: MapShape;
  /** Middle of the first line, on screen; the next ones are `size * LINE` lower. */
  x: number;
  y: number;
  /** "Kwadebouke" alone, "Croix-des-" and "Bouquets" where one line is too wide. */
  lines: string[];
  size: number;
};

/** From one line to the next, in letter sizes. */
export const LINE = 1.15;
/** Width of a letter, generous: a name that touches a border reads as its neighbour's. */
const LETTER = 0.6;

/** A name on one line, then on two, cut where the halves are most alike. */
function wordings(name: string): string[][] {
  const cuts = [...name.matchAll(/[- ]/g)].map((m) => m.index + 1);
  if (!cuts.length) return [[name]];
  const cut = cuts.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a));
  return [[name], [name.slice(0, cut).trim(), name.slice(cut)]];
}

/** Where a level line is inside the part, left to right. */
function crossings(part: Point[], y: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0, j = part.length - 1; i < part.length; j = i++) {
    const [xi, yi] = part[i]!;
    const [xj, yj] = part[j]!;
    if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  xs.sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i]!, xs[i + 1]!]);
  return spans;
}

const overlap = (a: [number, number][], b: [number, number][]) =>
  a.flatMap(([l, r]) =>
    b.map(([l2, r2]): [number, number] => [Math.max(l, l2), Math.min(r, r2)]).filter(([from, to]) => to > from),
  );

/** Middle of the best place for a box this big wholly inside the part, or null. */
function roomIn(part: Point[], width: number, height: number, avoid: readonly MapBox[], frame: MapFrame) {
  const ys = part.map((p) => p[1]);
  const top = Math.max(Math.min(...ys), 2) + height / 2;
  const bottom = Math.min(Math.max(...ys), frame.height - 2) - height / 2;
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  let best: { x: number; y: number; score: number } | null = null;
  const rows = 24;
  for (let i = 0; i <= rows && top <= bottom; i++) {
    const y = top + ((bottom - top) * i) / rows;
    let free: [number, number][] = [[3, frame.width - 3]];
    for (const at of [-0.5, -0.25, 0, 0.25, 0.5]) free = overlap(free, crossings(part, y + at * height));
    for (const box of avoid) {
      if (y + height / 2 <= box.top || y - height / 2 >= box.bottom) continue;
      free = overlap(free, [
        [-1e6, box.left],
        [box.right, 1e6],
      ]);
    }
    for (const [from, to] of free) {
      const spare = to - from - width;
      if (spare < 0) continue;
      // Roomy first, then near the middle.
      const score = Math.min(spare, height * 2) - Math.abs(y - middle) * 0.5;
      if (!best || score > best.score) best = { x: (from + to) / 2, y, score };
    }
  }
  return best;
}

/**
 * Which names to write, and where on screen: wholly inside their own place, on one line or
 * two, in the first of `sizes` (pixels) that fits; none is better than one over a neighbour.
 * A list beside the map has them all. Shapes are measured as `view` shows them; one that
 * is off screen gets no name.
 */
export function placeLabels(
  shapes: readonly MapShape[],
  view: MapView,
  sizes: readonly number[],
  { avoid = [], frame = MAP_FRAME }: { avoid?: readonly MapBox[]; frame?: MapFrame } = {},
): PlaceLabel[] {
  const placed: PlaceLabel[] = [];
  const taken: MapBox[] = [...avoid];
  for (const shape of shapes) {
    const parts = shape.parts
      .map((part) => part.map(([x, y]): Point => [x * view.scale + view.x, y * view.scale + view.y]))
      .sort((a, b) => b.length - a.length)
      .slice(0, 2);
    sizes.some((size) =>
      wordings(shape.name).some((lines) => {
        const width = Math.max(...lines.map((l) => l.length)) * size * LETTER;
        const height = lines.length * size * LINE;
        for (const part of parts) {
          const at = roomIn(part, width, height, taken, frame);
          if (!at) continue;
          placed.push({ shape, lines, size, x: at.x, y: at.y - height / 2 + (size * LINE) / 2 });
          taken.push({ left: at.x - width / 2, right: at.x + width / 2, top: at.y - height / 2, bottom: at.y + height / 2 });
          return true;
        }
        return false;
      }),
    );
  }
  return placed;
}

/** Department names at the whole-country view: at their middle, which may cross a commune line. */
export function departmentLabels(view: MapView, size: number): PlaceLabel[] {
  return departmentShapes.map((dep) => {
    const { x, y } = inView(view, dep);
    return { shape: { ...dep, d: "", parts: [] }, x, y, lines: [dep.name], size };
  });
}

/** Communes that touch this one (or nearly: the outlines are simplified), nearest first. */
export function neighboursOf(slug: string): MapShape[] {
  const self = communeShape(slug);
  if (!self) return [];
  const [l, t, r, b] = self.box;
  const points = self.parts.flat();
  return communeShapes
    .filter((s) => s !== self && s.box[0] <= r + NEAR && s.box[2] >= l - NEAR && s.box[1] <= b + NEAR && s.box[3] >= t - NEAR)
    .filter((s) => s.parts.some((part) => points.some(([x, y]) => distanceToEdge(part, x, y) < NEAR)))
    .sort((a, b2) => Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b2.x - self.x, b2.y - self.y));
}

/** The department holding most of these communes: where a map of them opens. Null for none. */
export function busiestDepartment(slugs: readonly string[]): Department | null {
  const count = new Map<Department, number>();
  for (const slug of slugs) {
    const shape = communeShape(slug);
    if (shape) count.set(shape.department, (count.get(shape.department) ?? 0) + 1);
  }
  let best: Department | null = null;
  for (const [department, n] of count) if (!best || n > count.get(best)!) best = department;
  return best;
}
