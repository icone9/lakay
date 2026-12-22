import { afterEach, expect, it, vi } from 'vitest';
import { areaDetail, areaRanking, areaSites } from './areas.server';
import { readRanking, rankingUrl } from './areas';
afterEach(() => { vi.unstubAllGlobals();vi.unstubAllEnvs(); });
function response(value: unknown) { vi.stubEnv('LAKAY_API_URL', 'https://api.test');vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: value } }))); }
const detail = { id: 'delmas', name: 'Delmas', official: 'Delmas', department: 'Lwès', lat: 18.5, lng: -72.3,
  progress: { score: 70, reported: 4, cleaned: 3, verifiedCleanups: 2, openWeight: 3, openReports: 1, activeSites: 2, workingSites: 1 },
  vote: { month: 3.5, monthVoters: 3, week: null, weekVoters: 1 }, points: { month: 120, contributors: 2 },
  ranks: { points: { place: 1, of: 4 }, vote: null, progress: { place: 2, of: 3 } }, totals: { cleanups: 2, bags: 6, teams: 1, providers: 0 } };

it('keeps only aggregate area numbers and rejects out-of-range scores', async () => {
  response({ items: [{ communityId: 'delmas', name: 'Delmas', department: 'Lwès', value: 4.2, count: 3, voterIds: ['private'] }], notEnough: 2 });
  const page = await areaRanking('vote', 'week');
  expect(page).toEqual({ items: [{ communityId: 'delmas', name: 'Delmas', department: 'Lwès', value: 4.2, count: 3 }], notEnough: 2, waiting: [] });
  response({ items: [], notEnough: 1, waiting: ['carrefour'] });
  expect(await areaRanking('vote', 'week')).toMatchObject({ waiting: ['carrefour'] });
  response({ items: [], notEnough: 1, waiting: ['<script>'] });
  await expect(areaRanking('vote', 'week')).rejects.toMatchObject({ kind: 'unavailable' });
  response({ items: [{ communityId: 'delmas', name: 'Delmas', department: 'Lwès', value: 7, count: 3 }], notEnough: 0 });
  await expect(areaRanking('vote', 'week')).rejects.toMatchObject({ kind: 'unavailable' });
  response(detail);
  expect(await areaDetail('delmas')).toMatchObject({ name: 'Delmas', ranks: { vote: null, progress: { place: 2, of: 3 } }, vote: { month: 3.5, week: null } });
  response({ ...detail, progress: { ...detail.progress, score: 140 } });
  await expect(areaDetail('delmas')).rejects.toMatchObject({ kind: 'unavailable' });
  response([{ id: 's1', kind: 'bin', name: 'Bak', stage: 'active', condition: 'full', verifiedAt: null, lastCheckedAt: null }, { id: 's2', kind: 'dump', name: 'Depo', stage: 'proposed', condition: 'ok', verifiedAt: 1, lastCheckedAt: 1 }]);
  expect(await areaSites('delmas')).toEqual([{ id: 's1', kind: 'bin', name: 'Bak', stage: 'active', condition: 'full', verified: false }, { id: 's2', kind: 'dump', name: 'Depo', stage: 'proposed', condition: 'ok', verified: true }]);
  response([{ id: 's1', kind: 'rocket', name: 'Bak', stage: 'active', condition: 'ok', verifiedAt: null }]);
  await expect(areaSites('delmas')).rejects.toMatchObject({ kind: 'unavailable' });
});
it('reads and writes ranking links, refusing unknown methods', () => {
  expect(readRanking('https://lakay.app/ranking')).toEqual({ method: 'points', period: 'month' });
  expect(readRanking('https://lakay.app/ranking?method=progress&period=all')).toEqual({ method: 'progress', period: 'all' });
  expect(() => readRanking('https://lakay.app/ranking?method=dirtiest')).toThrow();
  expect(rankingUrl('points', 'month')).toBe('/ranking');
  expect(rankingUrl('vote', 'week')).toBe('/ranking?method=vote&period=week');
});
