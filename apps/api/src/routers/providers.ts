import { collectionProviders as providers, collectionPlans as plans, communities, users, type Db, type ProviderHistory } from "@lakay/db";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { adminProcedure, fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { notifyAdminsProviderSubmitted, notifyProviderReviewed } from "../services/notices";

const id = z.string().min(1).max(64);
const revision = z.object({ id, version: z.number().int().positive() });
const area = z.object({ communityId: id, details: z.string().trim().min(3).max(200) });
const profile = z.object({ name: z.string().trim().min(3).max(80), description: z.string().trim().min(10).max(1000),
  contactPhone: z.string().regex(/^\+509\d{8}$/, "provider_phone"), disposalPolicy: z.string().trim().min(10).max(1000),
  serviceAreas: z.array(area).min(1).max(20).refine(a => new Set(a.map(x => x.communityId)).size === a.length, "provider_areas") });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const planContent = z.object({ name: z.string().trim().min(3).max(80), description: z.string().trim().min(10).max(1000),
  priceMinor: z.number().int().min(1).max(100_000_000),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(a => new Set(a).size === a.length, "provider_days"),
  windowStart: time, windowEnd: time, bagsPerPickup: z.number().int().min(1).max(100),
  acceptedWaste: z.string().trim().min(3).max(500), excludedWaste: z.string().trim().min(3).max(500),
  terms: z.string().trim().min(10).max(1500),
}).refine(p => p.windowStart < p.windowEnd, { message: "provider_window" });
type Provider = typeof providers.$inferSelect;
export const visible = sql`collection_providers.status = 'approved' AND EXISTS (SELECT 1 FROM users WHERE users.id = collection_providers.owner_id AND users.banned = 0)`;
const publicFields = { version: providers.version, id: providers.id, name: providers.name, description: providers.description, disposalPolicy: providers.disposalPolicy, serviceAreas: providers.serviceAreas };
async function load(db: Db, providerId: string) {
  const [p] = await db.select().from(providers).where(eq(providers.id, providerId));
  if (!p) fail("NOT_FOUND", "not_found");
  return p;
}
function owner(p: Provider, userId: string) { if (p.ownerId !== userId) fail("FORBIDDEN", "provider_owner"); }
async function validateAreas(db: Db, values: z.infer<typeof profile>) {
  const found = await db.select({ id: communities.id }).from(communities).where(inArray(communities.id, values.serviceAreas.map(a => a.communityId)));
  if (found.length !== values.serviceAreas.length) fail("BAD_REQUEST", "provider_areas");
}
function snapshot(p: z.infer<typeof profile>) { return { name: p.name, description: p.description, contactPhone: p.contactPhone, disposalPolicy: p.disposalPolicy, serviceAreas: p.serviceAreas }; }
async function change(db: Db, p: Provider, expected: number, actorId: string, action: string,
  values: Partial<typeof providers.$inferInsert>, guard: ReturnType<typeof sql>, note = "") {
  if (p.version !== expected) fail("CONFLICT", "provider_changed");
  const history: ProviderHistory[] = [...p.history, { version: expected + 1, actorId, action, note, at: Date.now(), snapshot: snapshot({ ...p, ...values }) }];
  if (["edited", "submitted", "reopen"].includes(action) && (history.length > 195 || new TextEncoder().encode(JSON.stringify(history)).length > 600_000)) fail("TOO_MANY_REQUESTS", "provider_history_limit");
  const rows = await db.update(providers).set({ ...values, version: expected + 1, history, updatedAt: new Date() })
    .where(and(eq(providers.id, p.id), eq(providers.version, expected), guard)).returning({ id: providers.id });
  if (!rows.length) fail("CONFLICT", "provider_changed");
  return { id: p.id };
}

export const providersRouter = router({
  create: protectedProcedure.input(profile.extend({ clientId: z.string().min(8).max(64) })).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db.select({ id: providers.id }).from(providers).where(and(eq(providers.ownerId, ctx.user.id), eq(providers.clientId, input.clientId)));
    if (existing) return existing;
    if (!ctx.user.name.trim() || !ctx.user.communityId) fail("BAD_REQUEST", "provider_profile");
    await validateAreas(ctx.db, input);
    const providerId = nanoid();
    const initial = [{ version: 1, actorId: ctx.user.id, action: "created", note: "", at: Date.now(), snapshot: snapshot(input) }];
    await ctx.db.run(sql`INSERT INTO collection_providers (id,owner_id,client_id,name,description,contact_phone,disposal_policy,service_areas,history)
      SELECT ${providerId},${ctx.user.id},${input.clientId},${input.name},${input.description},${input.contactPhone},${input.disposalPolicy},${JSON.stringify(input.serviceAreas)},${JSON.stringify(initial)}
      WHERE (SELECT COUNT(*) FROM collection_providers WHERE owner_id = ${ctx.user.id}) < 5 ON CONFLICT(owner_id,client_id) DO NOTHING`);
    const [created] = await ctx.db.select({ id: providers.id }).from(providers).where(and(eq(providers.ownerId, ctx.user.id), eq(providers.clientId, input.clientId)));
    if (!created) fail("TOO_MANY_REQUESTS", "provider_limit");
    return created;
  }),
  mine: protectedProcedure.input(z.object({ accountId: id })).query(({ ctx, input }) => {
    if (ctx.user.id !== input.accountId) fail("FORBIDDEN", "forbidden");
    return ctx.db.select().from(providers).where(eq(providers.ownerId, ctx.user.id)).orderBy(asc(providers.name), asc(providers.id));
  }),
  list: publicProcedure.input(z.object({ communityId: id.optional(), cursor: id.optional() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select(publicFields).from(providers).where(and(visible,
      input.communityId ? sql`EXISTS (SELECT 1 FROM json_each(${providers.serviceAreas}) a WHERE json_extract(a.value,'$.communityId') = ${input.communityId})` : undefined,
      input.cursor ? gt(providers.id, input.cursor) : undefined)).orderBy(asc(providers.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  get: publicProcedure.input(z.object({ id, accountId: id.nullable() })).query(async ({ ctx, input }) => {
    const user = await ctx.getUser();
    if ((user?.id ?? null) !== input.accountId) fail("FORBIDDEN", "forbidden");
    const p = await load(ctx.db, input.id);
    const manage = Boolean(user && !user.banned && user.id === p.ownerId);
    const admin = Boolean(user && !user.banned && user.role === "admin");
    const [publicRow] = await ctx.db.select(publicFields).from(providers).where(and(eq(providers.id, p.id), visible));
    if (!publicRow && !manage && !admin) fail("NOT_FOUND", "not_found");
    const rows = await ctx.db.select().from(plans).where(and(eq(plans.providerId, p.id), manage || admin ? undefined : eq(plans.status, "published"))).orderBy(asc(plans.id));
    const [account] = manage || admin ? await ctx.db.select({ name: users.name }).from(users).where(eq(users.id, p.ownerId)) : [];
    return { ownerName: account?.name ?? null, ...(publicRow ?? { ...snapshot(p), version: p.version }), id: p.id, plans: rows.map(({ clientId, ...plan }) => plan), canManage: manage, canReview: admin && !manage,
      private: manage || admin ? p : null };
  }),
  update: protectedProcedure.input(profile.extend(revision.shape)).mutation(async ({ ctx, input }) => {
    const p = await load(ctx.db, input.id); owner(p, ctx.user.id);
    if (p.status === "suspended") fail("FORBIDDEN", "provider_suspended");
    await validateAreas(ctx.db, input);
    return change(ctx.db, p, input.version, ctx.user.id, "edited", { ...snapshot(input), status: "draft" }, sql`${providers.ownerId} = ${ctx.user.id} AND ${providers.status} != 'suspended'`);
  }),
  submit: protectedProcedure.input(revision).mutation(async ({ ctx, input }) => {
    const p = await load(ctx.db, input.id); owner(p, ctx.user.id);
    if (!["draft", "rejected"].includes(p.status)) fail("BAD_REQUEST", "wrong_status");
    profile.parse(p); await validateAreas(ctx.db, p);
    const result = await change(ctx.db, p, input.version, ctx.user.id, "submitted", { status: "submitted" }, sql`${providers.ownerId} = ${ctx.user.id} AND ${providers.status} IN ('draft','rejected')`);
    notifyAdminsProviderSubmitted(ctx, p.id, ctx.user.id);
    return result;
  }),
  reviewQueue: adminProcedure.input(z.object({ accountId: id, status: z.enum(["submitted", "approved", "suspended"]).default("submitted"), cursor: id.optional() })).query(async ({ ctx, input }) => {
    if (input.accountId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    const rows = await ctx.db.select({ id: providers.id, name: providers.name, status: providers.status, ownerId: providers.ownerId }).from(providers)
      .where(and(eq(providers.status, input.status), input.cursor ? gt(providers.id, input.cursor) : undefined)).orderBy(asc(providers.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  review: adminProcedure.input(revision.extend({ action: z.enum(["approve", "reject", "suspend", "reopen"]), note: z.string().trim().min(10).max(1000) })).mutation(async ({ ctx, input }) => {
    const p = await load(ctx.db, input.id);
    if (p.ownerId === ctx.user.id) fail("FORBIDDEN", "provider_independent");
    const required = input.action === "suspend" ? "approved" : input.action === "reopen" ? "suspended" : "submitted";
    if (p.status !== required) fail("BAD_REQUEST", "wrong_status");
    if (input.action === "approve") {
      const [u] = await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, p.ownerId));
      if (!u || u.banned) fail("FORBIDDEN", "provider_ineligible");
    }
    const status = { approve: "approved", reject: "rejected", suspend: "suspended", reopen: "submitted" } as const;
    const result = await change(ctx.db, p, input.version, ctx.user.id, input.action, { status: status[input.action] },
      sql`${providers.ownerId} != ${ctx.user.id} AND ${providers.status} = ${required} ${input.action === 'approve' ? sql`AND EXISTS (SELECT 1 FROM users WHERE id = ${p.ownerId} AND banned = 0)` : sql``}`, input.note);
    if (input.action === "reopen") notifyAdminsProviderSubmitted(ctx, p.id, ctx.user.id);
    else notifyProviderReviewed(ctx, p.id, ctx.user.id);
    return result;
  }),
  createPlan: protectedProcedure.input(planContent.and(z.object({ providerId: id, clientId: z.string().min(8).max(64) }))).mutation(async ({ ctx, input }) => {
    const p = await load(ctx.db, input.providerId); owner(p, ctx.user.id);
    if (p.status === "suspended") fail("FORBIDDEN", "provider_suspended");
    const [existing] = await ctx.db.select({ id: plans.id }).from(plans).where(and(eq(plans.providerId, p.id), eq(plans.clientId, input.clientId)));
    if (existing) return existing;
    const planId = nanoid();
    await ctx.db.run(sql`INSERT INTO collection_plans (id,provider_id,client_id,name,description,price_minor,weekdays,window_start,window_end,bags_per_pickup,accepted_waste,excluded_waste,terms)
      SELECT ${planId},${p.id},${input.clientId},${input.name},${input.description},${input.priceMinor},${JSON.stringify([...input.weekdays].sort())},${input.windowStart},${input.windowEnd},${input.bagsPerPickup},${input.acceptedWaste},${input.excludedWaste},${input.terms}
      WHERE (SELECT COUNT(*) FROM collection_plans WHERE provider_id = ${p.id}) < 50
      AND EXISTS (SELECT 1 FROM collection_providers WHERE id = ${p.id} AND owner_id = ${ctx.user.id} AND status != 'suspended')
      ON CONFLICT(provider_id,client_id) DO NOTHING`);
    const [created] = await ctx.db.select({ id: plans.id }).from(plans).where(and(eq(plans.providerId, p.id), eq(plans.clientId, input.clientId)));
    if (!created) fail("TOO_MANY_REQUESTS", "provider_plan_limit");
    return created;
  }),
  updatePlan: protectedProcedure.input(planContent.and(revision)).mutation(async ({ ctx, input }) => {
    const [plan] = await ctx.db.select().from(plans).where(eq(plans.id, input.id));
    if (!plan) fail("NOT_FOUND", "not_found");
    const p = await load(ctx.db, plan.providerId); owner(p, ctx.user.id);
    if (p.status === "suspended") fail("FORBIDDEN", "provider_suspended");
    const rows = await ctx.db.update(plans).set({ ...input, weekdays: [...input.weekdays].sort(), status: "draft", version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(plans.id, input.id), eq(plans.version, input.version), sql`${plans.status} != 'archived'`, sql`EXISTS (SELECT 1 FROM collection_providers WHERE id = ${p.id} AND owner_id = ${ctx.user.id} AND status != 'suspended')`)).returning({ id: plans.id });
    if (!rows.length) fail("CONFLICT", "provider_changed");
    return rows[0]!;
  }),
  planStatus: protectedProcedure.input(revision.extend({ status: z.enum(["published", "paused", "archived"]) })).mutation(async ({ ctx, input }) => {
    const [plan] = await ctx.db.select().from(plans).where(eq(plans.id, input.id));
    if (!plan) fail("NOT_FOUND", "not_found");
    const p = await load(ctx.db, plan.providerId); owner(p, ctx.user.id);
    if (input.status === "published" && p.status !== "approved") fail("FORBIDDEN", "provider_approval_required");
    if (input.status === "published") planContent.parse(plan);
    const rows = await ctx.db.update(plans).set({ status: input.status, version: input.version + 1, updatedAt: new Date() })
      .where(and(eq(plans.id, input.id), eq(plans.version, input.version), sql`${plans.status} != 'archived'`,
        sql`EXISTS (SELECT 1 FROM collection_providers WHERE id = ${p.id} AND owner_id = ${ctx.user.id} ${input.status === 'published' ? sql`AND status = 'approved'` : sql``})`)).returning({ id: plans.id });
    if (!rows.length) fail("CONFLICT", "provider_changed");
    return rows[0]!;
  }),
});
