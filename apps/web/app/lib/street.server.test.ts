import { afterEach, expect, it, vi } from 'vitest';
import { areaBounds, depotSpots, trashSpots } from './street.server';
afterEach(() => { vi.unstubAllGlobals();vi.unstubAllEnvs(); });
function response(value: unknown) { vi.stubEnv('LAKAY_API_URL', 'https://api.test');vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: value } }))); }
const box = { minLat: 18.5, maxLat: 18.6, minLng: -72.4, maxLng: -72.2 };

it('keeps open and planned trash as places, never photos, and drops cleaned spots', async () => {
  response([
    { id: 'r1', lat: 18.55, lng: -72.3, category: 'general', severity: 'large', status: 'open', createdAt: 1, photoUrl: 'https://x/private.jpg', userId: 'u1' },
    { id: 'r2', lat: 18.56, lng: -72.31, category: 'plastic', severity: 'small', status: 'planned', createdAt: 1, photoUrl: null },
    { id: 'r3', lat: 18.57, lng: -72.32, category: 'general', severity: 'small', status: 'cleaned', createdAt: 1, photoUrl: null },
  ]);
  const spots = await trashSpots(box);
  expect(spots).toEqual([
    { id: 'r:r1', lat: 18.55, lng: -72.3, color: '#F0443A', icon: 'trash', label: 'Gwo pil' },
    { id: 'r:r2', lat: 18.56, lng: -72.31, color: '#FF8A1F', icon: 'trash', label: 'Ti pil · netwayaj planifye' },
  ]);
  expect(JSON.stringify(spots)).not.toContain('private');
  response([{ id: 'r1', lat: 918, lng: -72.3, severity: 'large', status: 'open' }]);
  await expect(trashSpots(box)).rejects.toMatchObject({ kind: 'unavailable' });
});

it('labels depo by kind and state', async () => {
  response([
    { id: 's1', lat: 18.55, lng: -72.3, kind: 'bin', name: 'Bak mache a', stage: 'active', condition: 'full' },
    { id: 's2', lat: 18.55, lng: -72.3, kind: 'dump', name: 'Depo', stage: 'proposed', condition: 'ok' },
  ]);
  expect(await depotSpots(box)).toEqual([
    { id: 's:s1', lat: 18.55, lng: -72.3, color: '#7C5CFF', icon: 'recycle', label: 'Bak mache a · Poubèl · Li plen' },
    { id: 's:s2', lat: 18.55, lng: -72.3, color: '#A3A69F', icon: 'recycle', label: 'Depo · Depotwa · Pwopoze' },
  ]);
  response([{ id: 's1', lat: 18.55, lng: -72.3, kind: 'rocket', name: 'X', stage: 'active', condition: 'ok' }]);
  await expect(depotSpots(box)).rejects.toMatchObject({ kind: 'unavailable' });
});

it('frames an area within the size the API accepts', () => {
  const b = areaBounds('delmas')!;
  expect(b.minLat).toBeLessThan(18.55);
  expect(b.maxLat).toBeGreaterThan(18.55);
  expect(b.maxLat - b.minLat).toBeLessThan(2);
  expect(b.maxLng - b.minLng).toBeLessThan(2);
  expect(areaBounds('nowhere')).toBeNull();
});
