import { communeOutline } from '@lakay/db/places';
import { publicApi, PublicApiError } from './public-api.server';
import { siteConditions, siteKinds } from './areas';
import { isId } from './directories';
import type { Bounds, StreetPin } from './street';

function invalid(): never { throw new PublicApiError('unavailable'); }
function row(v: unknown): Record<string, unknown> { return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid(); }
function list(v: unknown, max: number) { return Array.isArray(v) && v.length <= max ? v as unknown[] : invalid(); }
function id(v: unknown) { return typeof v === 'string' && isId(v) ? v : invalid(); }
function text(v: unknown, max = 120) { return typeof v === 'string' && v.length <= max ? v : invalid(); }
function coord(v: unknown, limit: number) { return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit ? v : invalid(); }
function oneOf<T extends string>(v: unknown, values: readonly T[]): T { return values.includes(v as T) ? v as T : invalid(); }

/** Around a commune's outline, a little wider; null for an unknown area. */
export function areaBounds(areaId: string): Bounds | null {
  const rings = communeOutline(areaId);
  if (!rings.length) return null;
  const b = { minLat: 90, maxLat: -90, minLng: 180, maxLng: -180 };
  for (const ring of rings) for (let i = 0; i + 1 < ring.length; i += 2) {
    b.minLng = Math.min(b.minLng, ring[i]!); b.maxLng = Math.max(b.maxLng, ring[i]!);
    b.minLat = Math.min(b.minLat, ring[i + 1]!); b.maxLat = Math.max(b.maxLat, ring[i + 1]!);
  }
  const pad = 0.005;
  return { minLat: b.minLat - pad, maxLat: b.maxLat + pad, minLng: b.minLng - pad, maxLng: b.maxLng + pad };
}

const severities = { small: 'Ti pil', medium: 'Pil mwayen', large: 'Gwo pil' } as const;
/** Open and planned trash only: a place, how bad, never a photo or who reported it. */
export async function trashSpots(bounds: Bounds): Promise<StreetPin[]> {
  return list(await publicApi('reports.inBounds', bounds), 300).flatMap(v => {
    const r = row(v);
    const status = oneOf(r.status, ['open', 'planned', 'cleaned'] as const);
    if (status === 'cleaned') return [];
    const severity = oneOf(r.severity, Object.keys(severities) as (keyof typeof severities)[]);
    return [{ id: `r:${id(r.id)}`, lat: coord(r.lat, 90), lng: coord(r.lng, 180), color: status === 'planned' ? '#FF8A1F' : '#F0443A', icon: 'trash' as const,
      label: `${severities[severity]}${status === 'planned' ? ' · netwayaj planifye' : ''}` }];
  });
}

const kinds = Object.keys(siteKinds) as (keyof typeof siteKinds)[];
const conditions = Object.keys(siteConditions) as (keyof typeof siteConditions)[];
export async function depotSpots(bounds: Bounds): Promise<StreetPin[]> {
  return list(await publicApi('sites.inBounds', bounds), 300).map(v => {
    const s = row(v);
    const kind = oneOf(s.kind, kinds), condition = oneOf(s.condition, conditions);
    const proposed = oneOf(s.stage, ['proposed', 'active'] as const) === 'proposed';
    return { id: `s:${id(s.id)}`, lat: coord(s.lat, 90), lng: coord(s.lng, 180), color: proposed ? '#A3A69F' : condition === 'ok' ? '#22A45D' : '#7C5CFF', icon: 'recycle' as const,
      label: `${text(s.name)} · ${siteKinds[kind]} · ${proposed ? 'Pwopoze' : siteConditions[condition]}` };
  });
}
