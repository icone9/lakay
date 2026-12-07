import { householdAddresses as addresses, collectionRequests as requests, collectionProviders as providers, collectionPlans as plans, communities, users, type HouseholdAddressDetails, type CollectionPlanSnapshot, type Db } from "@lakay/db";
import { haitiDate, pickupSchedulePreview, validDate } from "@lakay/db/recurrence";
import { haitiDayStart } from "@lakay/db/rules";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { inHaiti, latLng } from "../lib/geo";
import { fail, protectedProcedure, router } from "../lib/trpc";
const id = z.string().min(1).max(64);
const version = z.number().int().positive();
const revision = z.object({ id, version });
const addressContent = z.object({ label: z.string().trim().min(2).max(60), contactName: z.string().trim().min(2).max(80),
  contactPhone: z.string().regex(/^\+509\d{8}$/, "provider_phone"), communityId: id,
  street: z.string().trim().min(5).max(300), landmark: z.string().trim().max(200), instructions: z.string().trim().max(500), ...latLng,
}).refine(a => inHaiti(a.lat, a.lng), "outside_haiti");
const keyed = z.object({ accountId: id });
const status = z.enum(["requested", "awaiting_payment", "declined", "cancelled"]);
function account(actual: string, expected: string) { if (actual !== expected) fail("FORBIDDEN", "forbidden"); }
function addressSnapshot(a: HouseholdAddressDetails & { version: number }) {
  return { label: a.label, contactName: a.contactName, contactPhone: a.contactPhone, communityId: a.communityId, street: a.street, landmark: a.landmark, instructions: a.instructions, lat: a.lat, lng: a.lng, version: a.version };
}
function planSnapshot(p: typeof plans.$inferSelect): CollectionPlanSnapshot {
  return { name: p.name, description: p.description, version: p.version, priceMinor: p.priceMinor, currency: p.currency, billingPeriod: p.billingPeriod, weekdays: p.weekdays, windowStart: p.windowStart, windowEnd: p.windowEnd, bagsPerPickup: p.bagsPerPickup, acceptedWaste: p.acceptedWaste, excludedWaste: p.excludedWaste, terms: p.terms };
}
async function ownedAddress(db: Db, addressId: string, userId: string) {
  const [a] = await db.select().from(addresses).where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)));
  if (!a) fail("NOT_FOUND", "not_found"); return a;
}
async function community(db: Db, communityId: string) {
  const [c] = await db.select({ id: communities.id }).from(communities).where(eq(communities.id, communityId));
  if (!c) fail("BAD_REQUEST", "provider_areas");
}
const noOpenRequest = (addressId: string) => sql`NOT EXISTS (SELECT 1 FROM collection_requests WHERE address_id = ${addressId} AND status IN ('requested','awaiting_payment'))`;
const publicProvider = (providerId: string, expected: number) => sql`EXISTS (SELECT 1 FROM collection_providers p JOIN users u ON u.id = p.owner_id WHERE p.id = ${providerId} AND p.version = ${expected} AND p.status = 'approved' AND u.banned = 0)`;

export const householdsRouter = router({
  addresses: protectedProcedure.input(keyed).query(({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    return ctx.db.select().from(addresses).where(eq(addresses.userId, ctx.user.id)).orderBy(asc(addresses.createdAt), asc(addresses.id));
  }),
  createAddress: protectedProcedure.input(addressContent.and(z.object({ clientId: z.string().min(8).max(64) }))).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.userId, ctx.user.id), eq(addresses.clientId, input.clientId)));
    if (existing) return existing;
    await community(ctx.db, input.communityId);
    await ctx.db.run(sql`INSERT INTO household_addresses (id,user_id,client_id,label,contact_name,contact_phone,community_id,street,landmark,instructions,lat,lng)
      SELECT ${nanoid()},${ctx.user.id},${input.clientId},${input.label},${input.contactName},${input.contactPhone},${input.communityId},${input.street},${input.landmark},${input.instructions},${input.lat},${input.lng}
      WHERE (SELECT COUNT(*) FROM household_addresses WHERE user_id = ${ctx.user.id}) < 20 ON CONFLICT(user_id,client_id) DO NOTHING`);
    const [a] = await ctx.db.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.userId, ctx.user.id), eq(addresses.clientId, input.clientId)));
    if (!a) fail("TOO_MANY_REQUESTS", "household_address_limit"); return a;
  }),
  updateAddress: protectedProcedure.input(addressContent.and(revision)).mutation(async ({ ctx, input }) => {
    const a = await ownedAddress(ctx.db, input.id, ctx.user.id); await community(ctx.db, input.communityId);
    if (a.status !== "active" || a.version !== input.version) fail("CONFLICT", "household_changed");
    const rows = await ctx.db.update(addresses).set({ ...input, version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(addresses.id, input.id), eq(addresses.userId, ctx.user.id), eq(addresses.version, input.version), eq(addresses.status, "active"), noOpenRequest(input.id))).returning({ id: addresses.id });
    if (!rows.length) fail("CONFLICT", "household_address_busy"); return rows[0]!;
  }),
  archiveAddress: protectedProcedure.input(revision).mutation(async ({ ctx, input }) => {
    const a = await ownedAddress(ctx.db, input.id, ctx.user.id);
    if (a.version !== input.version || a.status !== "active") fail("CONFLICT", "household_changed");
    const rows = await ctx.db.update(addresses).set({ status: "archived", version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(addresses.id, input.id), eq(addresses.userId, ctx.user.id), eq(addresses.version, input.version), eq(addresses.status, "active"), noOpenRequest(input.id))).returning({ id: addresses.id });
    if (!rows.length) fail("CONFLICT", "household_address_busy"); return rows[0]!;
  }),
  request: protectedProcedure.input(z.object({ planId: id, planVersion: version, providerVersion: version, addressId: id, addressVersion: version,
    clientId: z.string().min(8).max(64), startDate: z.string().refine(validDate, "household_date"), consent: z.literal(true) })).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db.select({ id: requests.id }).from(requests).where(and(eq(requests.customerId, ctx.user.id), eq(requests.clientId, input.clientId)));
    if (existing) return existing;
    if (!ctx.user.name.trim() || !ctx.user.communityId) fail("BAD_REQUEST", "provider_profile");
    const address = await ownedAddress(ctx.db, input.addressId, ctx.user.id);
    const [plan] = await ctx.db.select().from(plans).where(eq(plans.id, input.planId));
    if (!plan) fail("NOT_FOUND", "not_found");
    const [provider] = await ctx.db.select().from(providers).where(eq(providers.id, plan.providerId));
    if (!provider || provider.ownerId === ctx.user.id) fail("FORBIDDEN", "household_self_request");
    if (provider.status !== "approved" || plan.status !== "published" || address.status !== "active" || provider.version !== input.providerVersion || plan.version !== input.planVersion || address.version !== input.addressVersion) fail("CONFLICT", "household_offer_changed");
    if (!provider.serviceAreas.some(a => a.communityId === address.communityId)) fail("BAD_REQUEST", "household_not_covered");
    const today = haitiDate(), end = new Date(Date.parse(`${today}T12:00:00Z`) + 180 * 86400000).toISOString().slice(0, 10);
    if (input.startDate < today || input.startDate > end) fail("BAD_REQUEST", "household_date");
    const providerTerms = { name: provider.name, version: provider.version, disposalPolicy: provider.disposalPolicy, serviceAreas: provider.serviceAreas };
    const history = [{ version: 1, actorId: ctx.user.id, action: "requested", note: "", at: Date.now() }];
    await ctx.db.run(sql`INSERT INTO collection_requests (id,customer_id,provider_id,plan_id,address_id,client_id,start_date,address_snapshot,plan_snapshot,provider_snapshot,history)
      SELECT ${nanoid()},${ctx.user.id},${provider.id},${plan.id},${address.id},${input.clientId},${input.startDate},${JSON.stringify(addressSnapshot(address))},${JSON.stringify(planSnapshot(plan))},${JSON.stringify(providerTerms)},${JSON.stringify(history)}
      WHERE ${publicProvider(provider.id, input.providerVersion)}
      AND EXISTS (SELECT 1 FROM collection_plans WHERE id = ${plan.id} AND provider_id = ${provider.id} AND version = ${input.planVersion} AND status = 'published')
      AND EXISTS (SELECT 1 FROM household_addresses WHERE id = ${address.id} AND user_id = ${ctx.user.id} AND version = ${input.addressVersion} AND status = 'active')
      AND (SELECT COUNT(*) FROM collection_requests WHERE customer_id = ${ctx.user.id} AND status IN ('requested','awaiting_payment')) < 10
      AND (SELECT COUNT(*) FROM collection_requests WHERE customer_id = ${ctx.user.id} AND created_at >= ${haitiDayStart()}) < 10
      ON CONFLICT DO NOTHING`);
    const [created] = await ctx.db.select({ id: requests.id }).from(requests).where(and(eq(requests.customerId, ctx.user.id), eq(requests.clientId, input.clientId)));
    if (!created) {
      const [open] = await ctx.db.select({ id: requests.id }).from(requests).where(and(eq(requests.addressId, address.id), eq(requests.providerId, provider.id), sql`${requests.status} IN ('requested','awaiting_payment')`));
      if (open) fail("CONFLICT", "household_duplicate");
      fail("CONFLICT", "household_request_limit_or_changed");
    }
    return created;
  }),
  mine: protectedProcedure.input(keyed.extend({ cursor: id.optional() })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    const rows = await ctx.db.select({ id: requests.id, status: requests.status, startDate: requests.startDate, provider: requests.providerSnapshot, plan: requests.planSnapshot, address: requests.addressSnapshot })
      .from(requests).where(and(eq(requests.customerId, ctx.user.id), input.cursor ? gt(requests.id, input.cursor) : undefined)).orderBy(asc(requests.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  inbox: protectedProcedure.input(keyed.extend({ providerId: id, status: status.default("requested"), cursor: id.optional() })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    const [p] = await ctx.db.select({ id: providers.id }).from(providers).where(and(eq(providers.id, input.providerId), eq(providers.ownerId, ctx.user.id)));
    if (!p) fail("NOT_FOUND", "not_found");
    const rows = await ctx.db.select({ id: requests.id, status: requests.status, startDate: requests.startDate, address: requests.addressSnapshot, plan: requests.planSnapshot }).from(requests)
      .where(and(eq(requests.providerId, input.providerId), eq(requests.status, input.status), input.cursor ? gt(requests.id, input.cursor) : undefined)).orderBy(asc(requests.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  get: protectedProcedure.input(keyed.extend({ id })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    const [r] = await ctx.db.select().from(requests).where(eq(requests.id, input.id));
    if (!r) fail("NOT_FOUND", "not_found");
    const [p] = await ctx.db.select().from(providers).where(eq(providers.id, r.providerId));
    if (r.customerId !== ctx.user.id && p?.ownerId !== ctx.user.id) fail("NOT_FOUND", "not_found");
    const [plan] = await ctx.db.select().from(plans).where(eq(plans.id, r.planId));
    const [owner] = p ? await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, p.ownerId)) : [];
    const [customer] = await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, r.customerId));
    const eligible = Boolean(p?.status === 'approved' && p.version === r.providerSnapshot.version && owner && !owner.banned && customer && !customer.banned && plan?.status === 'published' && plan.version === r.planSnapshot.version);
    return { ...r, isCustomer: r.customerId === ctx.user.id, isProvider: p?.ownerId === ctx.user.id, eligible,
      preview: r.status === 'awaiting_payment' && eligible ? pickupSchedulePreview({ ...r.planSnapshot, startDate: r.startDate }) : [],
      timeZone: "America/Port-au-Prince" as const };
  }),
  decide: protectedProcedure.input(revision.extend({ action: z.enum(["accept", "decline", "cancel"]), note: z.string().trim().min(10).max(500), confirmCoverage: z.boolean().default(false), confirmCapacity: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const [r] = await ctx.db.select().from(requests).where(eq(requests.id, input.id));
    if (!r) fail("NOT_FOUND", "not_found");
    const [p] = await ctx.db.select().from(providers).where(eq(providers.id, r.providerId));
    const isProvider = p?.ownerId === ctx.user.id, isCustomer = r.customerId === ctx.user.id;
    if (!isProvider && !isCustomer) fail("NOT_FOUND", "not_found");
    if (input.action !== 'cancel' && !isProvider) fail("FORBIDDEN", "provider_owner");
    if (r.version !== input.version) fail("CONFLICT", "household_changed");
    if (input.action === 'cancel' ? !['requested','awaiting_payment'].includes(r.status) : r.status !== 'requested') fail("BAD_REQUEST", "wrong_status");
    if (input.action === 'accept') {
      if (!input.confirmCoverage || !input.confirmCapacity) fail("BAD_REQUEST", "household_accept_checks");
      if (r.startDate < haitiDate()) fail("BAD_REQUEST", "household_date_expired");
    }
    if (input.action === 'cancel' && await ctx.db.get(sql`SELECT id FROM company_invoices WHERE request_id=${r.id} AND (status IN ('issued','company_accepted','accepted') OR (status='paid' AND period_end>${haitiDate()})) LIMIT 1`)) fail('CONFLICT', 'billing_cancel_first');
    const next = input.action === 'accept' ? 'awaiting_payment' : input.action === 'decline' ? 'declined' : 'cancelled';
    const history = [...r.history, { version: r.version + 1, actorId: ctx.user.id, action: input.action === 'accept' ? 'accepted' as const : input.action === 'decline' ? 'declined' as const : 'cancelled' as const, note: input.note, at: Date.now() }];
    const guard = input.action === 'accept' ? sql`${publicProvider(r.providerId, r.providerSnapshot.version)}
      AND EXISTS (SELECT 1 FROM collection_plans WHERE id = ${r.planId} AND version = ${r.planSnapshot.version} AND status = 'published')
      AND EXISTS (SELECT 1 FROM household_addresses WHERE id = ${r.addressId} AND version = ${r.addressSnapshot.version} AND status = 'active' AND user_id = ${r.customerId})
      AND EXISTS (SELECT 1 FROM users WHERE id = ${r.customerId} AND banned = 0)` : sql`1=1`;
    const rows = await ctx.db.update(requests).set({ status: next, version: r.version + 1, history, updatedAt: new Date() })
      .where(and(eq(requests.id, r.id), eq(requests.version, input.version), eq(requests.status, r.status), guard,
        isCustomer && input.action === 'cancel' ? eq(requests.customerId, ctx.user.id) : sql`EXISTS (SELECT 1 FROM collection_providers WHERE id = ${r.providerId} AND owner_id = ${ctx.user.id})`)).returning({ id: requests.id });
    if (!rows.length) fail("CONFLICT", "household_offer_changed"); return rows[0]!;
  }),
});
