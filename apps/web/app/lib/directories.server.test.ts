import { afterEach, expect, it, vi } from 'vitest';
import { cleanupDetail, cleanupDirectory, teamDetail } from './directories.server';
import { pageUrl, readFilters, when } from './directories';
import { publicApi } from './public-api.server';
afterEach(() => { vi.unstubAllGlobals();vi.unstubAllEnvs(); });
const event = { id: 'cleanup-1', title: 'Netwayaj', communityId: 'delmas', communityName: 'Delmas', teamId: null, teamName: null, startsAt: Date.UTC(2026, 11, 10, 13), status: 'verified', participants: 2, bagsCollected: 4, verifiedAt: Date.UTC(2026, 11, 10, 19), beforeUrl: 'https://api.test/media/photos/before.jpg', afterUrl: 'https://api.test/media/photos/after.jpg' };
function response(value: unknown) { vi.stubEnv('LAKAY_API_URL', 'https://api.test');vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: value } }))); }

it('strips private fields from cleanup and team responses before SSR serialization', async () => {
 response({ ...event, description: 'Public description', lat: 18.55, lng: -72.3, organizerName: 'Organizer', reviewReason: 'private note', participantsList: [{ phoneNumber: '+50937000001' }], viewer: { pointsEarned: 500 } });
 const cleanup = await cleanupDetail('cleanup-1');
 expect(cleanup.title).toBe('Netwayaj');expect(cleanup).not.toHaveProperty('reviewReason');expect(cleanup).not.toHaveProperty('viewer');expect(cleanup).not.toHaveProperty('participantsList');
 response({ id: 'team-1', name: 'Team', description: '', communityId: 'delmas', communityName: 'Delmas', members: 2, verified: 1, bags: 4, ownerName: 'Owner', ownerId: 'private-id', viewer: { removed: true } });
 const team = await teamDetail('team-1');expect(team.members).toBe(2);expect(team).not.toHaveProperty('ownerId');expect(team).not.toHaveProperty('viewer');
 expect(vi.mocked(fetch).mock.calls[0]?.[0].toString()).toContain('accountId');
 expect(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).toEqual({ Accept: 'application/json' });
});
it('never renders unverified proof and rejects malformed or oversized directory pages', async () => {
 response({ items: [{ ...event, status: 'submitted' }], nextCursor: null });
 const page = await cleanupDirectory({ scope: 'verified' });expect(page.items[0]?.beforeUrl).toBeNull();expect(page.items[0]?.afterUrl).toBeNull();
 response({ items: [{ ...event, participants: -1 }], nextCursor: null });
 await expect(cleanupDirectory({ scope: 'upcoming' })).rejects.toMatchObject({ kind: 'unavailable' });
 response({ items: Array(21).fill(event), nextCursor: null });await expect(cleanupDirectory({ scope: 'verified' })).rejects.toMatchObject({ kind: 'unavailable' });
 response({ ...event, status: 'verified', beforeUrl: 'javascript:alert(1)', description: '', lat: 18.55, lng: -72.3, organizerName: 'Name' });
 expect((await cleanupDetail('cleanup-1')).beforeUrl).toBeNull();
});
it('resolves API-relative media paths while rejecting protocol-relative URLs', async () => {
 response({ ...event, beforeUrl: '/media/photos/before.jpg', afterUrl: '//other.test/photo.jpg', description: '', lat: 18.55, lng: -72.3, organizerName: 'Name' });
 const detail = await cleanupDetail('cleanup-1');expect(detail.beforeUrl).toBe('https://api.test/media/photos/before.jpg');expect(detail.afterUrl).toBeNull();
});
it('round-trips pagination, resets filters, validates user URLs, and formats Haiti time', () => {
 const cursor = { at: event.startsAt, id: 'cleanup-1' };
 const url = pageUrl('/cleanups', { communityId: 'delmas', scope: 'verified', cursor });
 expect(readFilters('https://lakay.test'+url)).toEqual({ communityId: 'delmas', scope: 'verified', cursor });
 expect(pageUrl('/teams', { communityId: 'delmas' })).toBe('/teams?community=delmas');
 for (const query of ['scope=private', 'community=../private', 'cursor=null', 'cursor=%7Bbad', 'cursor='+encodeURIComponent(JSON.stringify({ at: -1, id: 'x' }))]) expect(() => readFilters('https://lakay.test/cleanups?'+query)).toThrow();
 expect(when(event.startsAt)).toContain('08:00');
});
it('distinguishes missing entities from outages without forwarding browser credentials', async () => {
 vi.stubEnv('LAKAY_API_URL', 'https://api.test');vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'missing' }, { status: 404 })));
 await expect(publicApi('cleanups.publicGet', { id: 'missing' })).rejects.toMatchObject({ kind: 'not-found' });
 vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'down' }, { status: 503 })));
 await expect(publicApi('teams.list', {})).rejects.toMatchObject({ kind: 'unavailable' });
 expect(vi.mocked(fetch).mock.calls[0]?.[1]).not.toHaveProperty('credentials');
});
