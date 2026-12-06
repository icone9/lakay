import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionPlans, collectionProviders, collectionRequests, householdAddresses, cleanups, manualPayouts, fundContributions, users } from "@lakay/db";
import { haitiDate, haitiInstant } from "@lakay/db/recurrence";
import { eq, sql } from "drizzle-orm";
import { testKit, type TestKit } from "./test-kit";
let k: TestKit;
beforeEach(async () => { k = await testKit(); });
const address = (extra = {}) => ({ label: 'Lakay mwen', contactName: 'Kliyan tès', contactPhone: '+50937000002', communityId: 'delmas', street: 'Delmas 33, kay nimewo 12', landmark: 'Bò lekòl la', instructions: 'Rele lè ou devan pòt la', lat: 18.55, lng: -72.3, ...extra });
const date = () => new Date(Date.parse(`${haitiDate()}T12:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10);
async function setup() {
  const customer = await k.makeUser('Customer'), owner = await k.makeUser('Provider'), other = await k.makeUser('Unrelated'), admin = await k.makeUser('Admin', 'admin');
  const c = k.as(customer), p = k.as(owner);
  const [provider] = await k.db.insert(collectionProviders).values({ id: 'provider-test', ownerId: owner.id, clientId: 'provider-client', name: 'Koleksyon tès', description: 'Test collection service', contactPhone: '+50937000001', disposalPolicy: 'Test disposal destination', serviceAreas: [{ communityId: 'delmas', details: 'Delmas 33' }], status: 'approved' }).returning();
  const [plan] = await k.db.insert(collectionPlans).values({ id: 'plan-test', providerId: provider!.id, clientId: 'plan-client', name: 'Plan kay', description: 'Collection service for households', priceMinor: 100000, weekdays: [1,4], windowStart: '08:00', windowEnd: '12:00', bagsPerPickup: 3, acceptedWaste: 'Fatra kay', excludedWaste: 'Fatra medikal', terms: 'Kontakte nou pou anile oswa yon pasaj rate.', status: 'published' }).returning();
  const a = await c.households.createAddress({ ...address(), clientId: 'address-client' });
  const input = { planId: plan!.id, planVersion: 1, providerVersion: 1, addressId: a.id, addressVersion: 1, clientId: 'request-client', startDate: date(), consent: true as const };
  const read = (requestId: string) => c.households.get({ id: requestId, accountId: customer.id });
  const accept = (requestId: string, version = 1) => p.households.decide({ id: requestId, version, action: 'accept', note: 'Coverage, access and capacity checked.', confirmCoverage: true, confirmCapacity: true });
  return { customer, owner, other, admin, c, p, provider: provider!, plan: plan!, a, input, read, accept };
}
describe('private household enrollment', () => {
  it('keeps addresses private, validates input, and handles retries, revisions and archival', async () => {
    const s = await setup();
    expect(await s.c.households.createAddress({ ...address({ street: 'Never replace on retry' }), clientId: 'address-client' })).toEqual(s.a);
    expect((await s.c.households.addresses({ accountId: s.customer.id }))[0]!.street).toBe(address().street);
    await expect(s.c.households.addresses({ accountId: s.owner.id })).rejects.toThrow('forbidden');
    expect(await s.p.households.addresses({ accountId: s.owner.id })).toEqual([]);
    await expect(s.p.households.updateAddress({ ...address(), id: s.a.id, version: 1 })).rejects.toThrow('not_found');
    for (const data of [{ lat: 40 }, { communityId: 'fake' }, { street: 'x' }, { contactPhone: '+15550001111' }]) await expect(s.c.households.createAddress({ ...address(data), clientId: 'invalid-address' })).rejects.toThrow();
    await s.c.households.updateAddress({ ...address({ street: 'Delmas 33, kay nimewo 14' }), id: s.a.id, version: 1 });
    await expect(s.c.households.updateAddress({ ...address(), id: s.a.id, version: 1 })).rejects.toThrow('household_changed');
    await s.c.households.archiveAddress({ id: s.a.id, version: 2 });
    await expect(s.c.households.request({ ...s.input, addressVersion: 3 })).rejects.toThrow('household_offer_changed');
    expect(await k.as(null).households.addresses({ accountId: s.customer.id }).catch(() => null)).toBeNull();
  });
  it('snapshots consented terms, shares only with the selected provider, and deduplicates races', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input);
    expect(await s.c.households.request({ ...s.input, startDate: haitiDate() })).toEqual(r);
    const d = await s.read(r.id); expect(d.planSnapshot.priceMinor).toBe(100000); expect(d.addressSnapshot.street).toBe(address().street); expect(d.status).toBe('requested'); expect(d.preview).toEqual([]);
    for (const u of [s.other, s.admin]) await expect(k.as(u).households.get({ id: r.id, accountId: u.id })).rejects.toThrow('not_found');
    await expect(s.c.households.get({ id: r.id, accountId: s.owner.id })).rejects.toThrow('forbidden');
    expect((await s.p.households.inbox({ accountId: s.owner.id, providerId: s.provider.id })).items[0]!.address.street).toBe(address().street);
    await expect(k.as(s.other).households.inbox({ accountId: s.other.id, providerId: s.provider.id })).rejects.toThrow('not_found');
    await expect(s.c.households.request({ ...s.input, clientId: 'second-request' })).rejects.toThrow('household_duplicate');
    await s.c.households.decide({ id: r.id, version: 1, action: 'cancel', note: 'Withdraw the test request.' });
    const results = await Promise.allSettled(['request-race-a','request-race-b'].map(clientId => s.c.households.request({ ...s.input, clientId })));
    expect(results.filter(v => v.status === 'fulfilled')).toHaveLength(1);
    expect(await k.db.select().from(collectionRequests)).toHaveLength(2);
  });
  it('requires coverage and capacity confirmation, then previews without starting service or moving money', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input);
    await expect(s.c.households.decide({ id: r.id, version: 1, action: 'accept', note: 'Customer cannot accept own request.' })).rejects.toThrow('provider_owner');
    await expect(s.p.households.decide({ id: r.id, version: 1, action: 'accept', note: 'Missing the capacity confirmation.', confirmCoverage: true })).rejects.toThrow('household_accept_checks');
    await s.accept(r.id); const d = await s.read(r.id);
    expect(d.status).toBe('awaiting_payment'); expect(d.preview).toHaveLength(6); expect(d.eligible).toBe(true); expect(d.history.map(h => h.action)).toEqual(['requested','accepted']);
    expect(d.preview.every(w => w.startsAt > Date.now() && w.endsAt > w.startsAt)).toBe(true);
    expect(await k.db.select().from(cleanups)).toHaveLength(0); expect(await k.db.select().from(manualPayouts)).toHaveLength(0); expect(await k.db.select().from(fundContributions)).toHaveLength(0);
    await expect(s.accept(r.id)).rejects.toThrow();
    await expect(k.db.run(sql`UPDATE collection_requests SET status = 'active', version = 3 WHERE id = ${r.id}`)).rejects.toThrow();
  });
  it('locks addresses during open requests, retains snapshots after cancellation, and blocks DB tampering', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input);
    await expect(s.c.households.updateAddress({ ...address(), id: s.a.id, version: 1 })).rejects.toThrow('household_address_busy');
    await expect(s.c.households.archiveAddress({ id: s.a.id, version: 1 })).rejects.toThrow('household_address_busy');
    await expect(k.db.update(householdAddresses).set({ street: 'Tampered' }).where(eq(householdAddresses.id, s.a.id))).rejects.toThrow();
    await expect(k.db.update(collectionRequests).set({ planSnapshot: { ...(await s.read(r.id)).planSnapshot, priceMinor: 1 } }).where(eq(collectionRequests.id, r.id))).rejects.toThrow();
    await s.accept(r.id); await s.c.households.decide({ id: r.id, version: 2, action: 'cancel', note: 'No service will be activated.' });
    await s.c.households.updateAddress({ ...address({ street: 'Delmas 33, new entrance' }), id: s.a.id, version: 1 });
    const d = await s.read(r.id); expect(d.addressSnapshot.street).toBe(address().street); expect(d.preview).toEqual([]); expect(d.history).toHaveLength(3);
  });
  it('rejects uncovered addresses, stale offers, self requests and expired requested start dates', async () => {
    const s = await setup();
    const outside = await s.c.households.createAddress({ ...address({ communityId: 'carrefour' }), clientId: 'uncovered-address' });
    await expect(s.c.households.request({ ...s.input, addressId: outside.id })).rejects.toThrow('household_not_covered');
    await expect(s.c.households.request({ ...s.input, planVersion: 2 })).rejects.toThrow('household_offer_changed');
    await expect(s.c.households.request({ ...s.input, startDate: '2020-01-01' })).rejects.toThrow('household_date');
    await expect(s.c.households.request({ ...s.input, consent: false as true })).rejects.toThrow();
    const ownAddress = await s.p.households.createAddress({ ...address(), clientId: 'owner-address' });
    await expect(s.p.households.request({ ...s.input, addressId: ownAddress.id })).rejects.toThrow('household_self_request');
    const r = await s.c.households.request(s.input);
    const now = vi.spyOn(Date, 'now').mockReturnValue(haitiInstant(s.input.startDate, '23:00')! + 86400000);
    try { await expect(s.accept(r.id)).rejects.toThrow('household_date_expired'); } finally { now.mockRestore(); }
  });
  it('blocks acceptance after offer changes or bans; preserves agreed prices and hides unusable previews', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input);
    await k.db.update(collectionPlans).set({ version: 2, priceMinor: 200000 }).where(eq(collectionPlans.id, s.plan.id));
    await expect(s.accept(r.id)).rejects.toThrow('household_offer_changed');
    expect((await s.read(r.id)).planSnapshot.priceMinor).toBe(100000);
    await k.db.update(collectionPlans).set({ version: 1 }).where(eq(collectionPlans.id, s.plan.id));
    await k.db.update(users).set({ banned: true }).where(eq(users.id, s.customer.id));
    await expect(s.accept(r.id)).rejects.toThrow('household_offer_changed');
    await k.db.update(users).set({ banned: false }).where(eq(users.id, s.customer.id)); await s.accept(r.id);
    await k.db.update(collectionProviders).set({ status: 'suspended', version: 2 }).where(eq(collectionProviders.id, s.provider.id));
    const d = await s.read(r.id); expect(d.status).toBe('awaiting_payment'); expect(d.eligible).toBe(false); expect(d.preview).toEqual([]); expect(d.planSnapshot.priceMinor).toBe(100000);
    await s.p.households.decide({ id: r.id, version: 2, action: 'cancel', note: 'Service unavailable; cancel enrollment.' });
  });
  it('serializes acceptance against withdrawal and keeps a single decision history', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input);
    const results = await Promise.allSettled([s.accept(r.id), s.c.households.decide({ id: r.id, version: 1, action: 'cancel', note: 'Withdraw request before approval.' })]);
    expect(results.filter(v => v.status === 'fulfilled')).toHaveLength(1);
    const d = await s.read(r.id); expect(d.version).toBe(2); expect(d.history).toHaveLength(2);
    if (d.status === 'cancelled') expect(d.preview).toEqual([]);
  });
  it('serializes address changes against request submission', async () => {
    const s = await setup();
    const results = await Promise.allSettled([s.c.households.request(s.input), s.c.households.updateAddress({ ...address({ street: 'Different entrance at Delmas 33' }), id: s.a.id, version: 1 })]);
    expect(results.filter(v => v.status === 'fulfilled')).toHaveLength(1);
    const rows = await k.db.select().from(collectionRequests);
    if (rows.length) expect(rows[0]!.addressSnapshot.street).toBe(address().street);
    else expect((await s.c.households.addresses({ accountId: s.customer.id }))[0]!.version).toBe(2);
  });
  it('bounds address/request creation and paginates private lists without duplicates', async () => {
    const s = await setup(); const r = await s.c.households.request(s.input); const saved = (await s.read(r.id));
    const extra = Array.from({ length: 21 }, (_, i) => k.db.insert(householdAddresses).values({ ...address(), id: `fixture-address-${i}`, userId: s.customer.id, clientId: `fixture-address-client-${i}` }));
    await k.db.batch(extra as [typeof extra[number], ...typeof extra[number][]]);
    await expect(s.c.households.createAddress({ ...address(), clientId: 'over-address-quota' })).rejects.toThrow('household_address_limit');
    const fixtures = Array.from({ length: 20 }, (_, i) => k.db.insert(collectionRequests).values({ id: `fixture-request-${i}`, customerId: s.customer.id, providerId: s.provider.id, planId: s.plan.id, addressId: `fixture-address-${i}`, clientId: `fixture-request-client-${i}`, startDate: s.input.startDate, addressSnapshot: saved.addressSnapshot, planSnapshot: saved.planSnapshot, providerSnapshot: saved.providerSnapshot, history: [{ version: 1, actorId: s.customer.id, action: 'requested', note: '', at: Date.now() }] }));
    await k.db.batch(fixtures as [typeof fixtures[number], ...typeof fixtures[number][]]);
    await expect(s.c.households.request({ ...s.input, addressId: 'fixture-address-20', clientId: 'over-request-quota' })).rejects.toThrow('household_request_limit_or_changed');
    const first = await s.c.households.mine({ accountId: s.customer.id }); const second = await s.c.households.mine({ accountId: s.customer.id, cursor: first.nextCursor! });
    expect(first.items).toHaveLength(20); expect(second.items).toHaveLength(1); expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items,...second.items].map(v => v.id)).size).toBe(21);
    const queue = await s.p.households.inbox({ accountId: s.owner.id, providerId: s.provider.id });
    expect(queue.items).toHaveLength(20); expect((await s.p.households.inbox({ accountId: s.owner.id, providerId: s.provider.id, cursor: queue.nextCursor! })).items).toHaveLength(1);
  });

});
