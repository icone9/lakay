import { COMMUNE_SHAPES } from "./commune-shapes";
import { type CommuneSeed, COMMUNITIES } from "./communities";
import { distanceM } from "./rules";

type Point = { lat: number; lng: number };

/** Ray casting over a flat [lng, lat, …] ring. */
function inRing(p: Point, ring: number[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!;
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Squared distance (in degrees, longitude scaled for latitude) from a point to a ring's edges. */
function ringDistance2(p: Point, ring: number[]): number {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const px = p.lng * k;
  let best = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j]! * k, ay = ring[j + 1]!, bx = ring[i]! * k, by = ring[i + 1]!;
    const dx = bx - ax, dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (p.lat - ay) * dy) / (dx * dx + dy * dy))) : 0;
    const ex = ax + t * dx - px, ey = ay + t * dy - p.lat;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return best;
}

/**
 * The commune a point is in. A point outside every outline — a beach or harbour past the
 * simplified coastline — goes to the commune whose border is closest.
 */
export function communeAt(point: Point): CommuneSeed {
  let closest = COMMUNITIES[0]!;
  let closestD = Infinity;
  for (const c of COMMUNITIES) {
    for (const ring of COMMUNE_SHAPES[c.slug] ?? []) {
      if (inRing(point, ring)) return c;
      const d = ringDistance2(point, ring);
      if (d < closestD) {
        closest = c;
        closestD = d;
      }
    }
  }
  return closest;
}

/** The commune whose centre is closest. Prefer `communeAt`. */
export function nearestCommune(point: Point): CommuneSeed {
  let best = COMMUNITIES[0]!;
  let bestD = Infinity;
  for (const c of COMMUNITIES) {
    const d = distanceM(point, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** A commune's outline, as flat [lng, lat, …] rings (simplified); none for an unknown slug. */
export function communeOutline(slug: string | null | undefined): number[][] {
  return slug ? (COMMUNE_SHAPES[slug] ?? []) : [];
}

export function communeBySlug(slug: string | null | undefined): CommuneSeed | undefined {
  return slug ? COMMUNITIES.find((c) => c.slug === slug) : undefined;
}

/** Lowercase, accents and punctuation stripped: "Pétion-Ville" → "petion ville". */
export function foldForSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Matches the Kreyòl name, the official name or the department, ignoring accents. */
export function searchCommunes(query: string): readonly CommuneSeed[] {
  const q = foldForSearch(query);
  if (!q) return COMMUNITIES;
  return COMMUNITIES.filter((c) =>
    [c.name, c.official, c.department].some((field) => foldForSearch(field).includes(q)),
  );
}
