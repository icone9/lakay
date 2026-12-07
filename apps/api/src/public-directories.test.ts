import { beforeEach, expect, it } from 'vitest';
import { cleanupParticipants, cleanups } from '@lakay/db';
import { testKit, type TestKit } from './test-kit';
let k: TestKit;
beforeEach(async () => { k = await testKit(); });

it('paginates public cleanup directories without ties, filters communes and separates verified work', async () => {
  const owner = await k.makeUser('Organizer');
  const time = new Date(Date.now() + 86400000);
  const values = Array.from({ length: 23 }, (_, n) => ({ id: `event-${String(n).padStart(2, '0')}`, organizerId: owner.id, title: `Netwayaj ${n}`, communityId: 'delmas', lat: 18.55, lng: -72.3, startsAt: time }));
  await k.db.batch(values.map(value => k.db.insert(cleanups).values(value)) as never);
  await k.db.insert(cleanups).values([
    { id: 'other-commune', organizerId: owner.id, title: 'Kafou', communityId: 'carrefour', lat: 18.55, lng: -72.3, startsAt: time },
    { id: 'verified', organizerId: owner.id, title: 'Travay verifye', communityId: 'delmas', lat: 18.55, lng: -72.3, startsAt: time, status: 'verified', verifiedAt: new Date(), bagsCollected: 4 },
    { id: 'old-planned', organizerId: owner.id, title: 'Old', communityId: 'delmas', lat: 18.55, lng: -72.3, startsAt: new Date(Date.now()-86400000) },
    { id: 'long-active', organizerId: owner.id, title: 'Active', communityId: 'delmas', lat: 18.55, lng: -72.3, startsAt: new Date(Date.now()-86400000), status: 'active' },
  ]);
  const api = k.as(null).cleanups;
  const first = await api.directory({ communityId: 'delmas', scope: 'upcoming' });
  const second = await api.directory({ communityId: 'delmas', scope: 'upcoming', cursor: first.nextCursor! });
  const ids = [...first.items, ...second.items].map(c => c.id);
  expect(first.items).toHaveLength(20);expect(ids).toHaveLength(24);expect(new Set(ids).size).toBe(24);expect(second.nextCursor).toBeNull();
  expect(ids).toContain('long-active');expect(ids).not.toContain('old-planned');expect(ids).not.toContain('other-commune');expect(ids).not.toContain('verified');
  expect((await api.directory({ scope: 'verified' })).items.map(c => c.id)).toEqual(['verified']);
  expect((await api.directory({ scope: 'upcoming', teamId: 'missing' })).items).toEqual([]);
});

it('returns only public detail fields and verified evidence, with attendance totals excluding unconfirmed people', async () => {
  const owner = await k.makeUser('Organizer'), visitor = await k.makeUser('Visitor');
  const team = await k.as(owner).teams.create({ name: 'Ekip Delmas', communityId: 'delmas', clientId: 'public-team-test' });
  const before = await k.makePhoto(owner.id), after = await k.makePhoto(owner.id);
  await k.db.insert(cleanups).values({ id: 'public-detail', title: 'Place cleanup', description: 'Description', organizerId: owner.id, teamId: team.id, communityId: 'delmas', startsAt: new Date(Date.now()+86400000), lat: 18.55, lng: -72.3, status: 'submitted', beforePhotoId: before, afterPhotoId: after, reviewReason: 'Private reviewer note' });
  await k.db.insert(cleanupParticipants).values([{ cleanupId: 'public-detail', userId: owner.id }, { cleanupId: 'public-detail', userId: visitor.id }]);
  const api = k.as(null).cleanups;
  const detail = await api.publicGet({ id: 'public-detail' });
  expect(detail).toMatchObject({ organizerName: 'Organizer', teamName: 'Ekip Delmas', beforeUrl: null, afterUrl: null, participants: 2 });
  for (const field of ['reviewReason', 'organizerId', 'participantsList', 'beforePhotoId', 'verifiedBy', 'viewer']) expect(detail).not.toHaveProperty(field);
  const { eq } = await import('drizzle-orm');
  await k.db.update(cleanups).set({ status: 'verified', verifiedAt: new Date() }).where(eq(cleanups.id, 'public-detail'));
  const verified = await api.publicGet({ id: 'public-detail' });
  expect(verified.participants).toBe(1);expect(verified.beforeUrl).toBeTruthy();expect(verified.afterUrl).toBeTruthy();
  expect((await api.directory({ scope: 'verified', teamId: team.id })).items).toHaveLength(1);
  await expect(api.publicGet({ id: 'missing' })).rejects.toThrow('not_found');
  await expect(api.publicGet({ id: '../private' })).rejects.toThrow();
});
