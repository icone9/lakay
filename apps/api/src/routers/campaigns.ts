import { cleanupCampaigns, cleanups, teams, teamMembers, type CampaignHistoryEntry, type Db } from "@lakay/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { adminProcedure, fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { notifyAdminsCampaignSubmitted, notifyCampaignReviewed } from "../services/notices";
import { assertTeamOrganizer } from "../services/teams";

const id = z.string().min(1).max(64);
const item = z.object({ category: z.enum(["expense", "compensation"]), label: z.string().trim().min(3).max(100),
  amountMinor: z.number().int().min(1).max(100_000_000), recipient: z.string().trim().min(3).max(120) });
const content = z.object({ title: z.string().trim().min(3).max(80), description: z.string().trim().min(10).max(1500),
  completionCriteria: z.string().trim().min(10).max(1000), budget: z.array(item).min(1).max(20) });
const revision = z.object({ id, version: z.number().int().positive() });
type Campaign = typeof cleanupCampaigns.$inferSelect;
function totals(budget: z.infer<typeof item>[]) {
  const expenseMinor = budget.filter(i => i.category === "expense").reduce((n, i) => n + i.amountMinor, 0);
  const compensationMinor = budget.filter(i => i.category === "compensation").reduce((n, i) => n + i.amountMinor, 0);
  if (expenseMinor + compensationMinor > 100_000_000) fail("BAD_REQUEST", "campaign_budget_limit");
  return { expenseMinor, compensationMinor };
}
async function load(db: Db, campaignId: string) {
  const [row] = await db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, campaignId));
  if (!row) fail("NOT_FOUND", "not_found");
  return row;
}
function organizerGuard(teamId: string, userId: string) {
  return sql`EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id = t.id WHERE t.id = ${teamId}
    AND m.user_id = ${userId} AND m.status = 'active' AND (t.owner_id = ${userId} OR m.role = 'organizer'))`;
}
function plannedGuard(cleanupId: string, teamId: string) {
  return sql`EXISTS (SELECT 1 FROM cleanups c WHERE c.id = ${cleanupId} AND c.team_id = ${teamId}
    AND c.status = 'planned' AND c.starts_at > ${Date.now()})`;
}
function independentGuard(c: Campaign, userId: string) {
  return sql`${c.createdBy} != ${userId}
    AND NOT EXISTS (SELECT 1 FROM cleanups WHERE id = ${c.cleanupId} AND organizer_id = ${userId})
    AND NOT EXISTS (SELECT 1 FROM teams WHERE id = ${c.teamId} AND owner_id = ${userId})
    AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = ${c.teamId} AND user_id = ${userId} AND status = 'active')
    AND NOT EXISTS (SELECT 1 FROM cleanup_participants WHERE cleanup_id = ${c.cleanupId} AND user_id = ${userId})`;
}
function entry(version: number, action: CampaignHistoryEntry["action"], actorId: string, note = "", snapshot?: CampaignHistoryEntry["snapshot"]): CampaignHistoryEntry {
  return { version, action, actorId, note, at: Date.now(), ...(snapshot ? { snapshot } : {}) };
}
// A single guarded row update keeps budget, totals, state and audit history atomic on D1.
async function change(db: Db, c: Campaign, expected: number, actorId: string, action: CampaignHistoryEntry["action"],
  values: Partial<typeof cleanupCampaigns.$inferInsert>, guard: ReturnType<typeof sql>, note = "") {
  if (c.version !== expected) fail("CONFLICT", "campaign_changed");
  const history = [...c.history, entry(expected + 1, action, actorId, note, action === "edited" ? { title: values.title ?? c.title, description: values.description ?? c.description, completionCriteria: values.completionCriteria ?? c.completionCriteria, budget: values.budget ?? c.budget } : undefined)];
  // Leave room for a final review/withdrawal even after many edit cycles.
  if ((action === "edited" || action === "submitted") && (history.length > 195 || new TextEncoder().encode(JSON.stringify(history)).length > 500_000)) fail("TOO_MANY_REQUESTS", "campaign_history_limit");
  const rows = await db.update(cleanupCampaigns).set({ ...values, version: expected + 1, updatedAt: new Date(), history })
    .where(and(eq(cleanupCampaigns.id, c.id), eq(cleanupCampaigns.version, expected), guard)).returning({ id: cleanupCampaigns.id });
  if (!rows.length) fail("CONFLICT", "campaign_changed");
  return { id: c.id };
}
export const campaignsRouter = router({
  approvedForCleanup: publicProcedure.input(z.object({ cleanupId: id })).query(async ({ ctx, input }) => {
    return (await ctx.db.select({ id: cleanupCampaigns.id }).from(cleanupCampaigns)
      .where(and(eq(cleanupCampaigns.cleanupId, input.cleanupId), eq(cleanupCampaigns.status, "approved"))))[0] ?? null;
  }),
  list: publicProcedure.input(z.object({ teamId: id, cursor: id.optional() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select({ id: cleanupCampaigns.id, title: cleanupCampaigns.title, expenseMinor: cleanupCampaigns.expenseMinor,
      compensationMinor: cleanupCampaigns.compensationMinor, cleanupId: cleanupCampaigns.cleanupId, currency: cleanupCampaigns.currency })
      .from(cleanupCampaigns).where(and(eq(cleanupCampaigns.teamId, input.teamId), eq(cleanupCampaigns.status, "approved"),
        input.cursor ? sql`${cleanupCampaigns.id} > ${input.cursor}` : undefined)).orderBy(asc(cleanupCampaigns.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  managed: protectedProcedure.input(z.object({ teamId: id, accountId: id, cursor: id.optional() })).query(async ({ ctx, input }) => {
    await assertTeamOrganizer(ctx.db, input.teamId, ctx.user.id);
    const rows = await ctx.db.select({ id: cleanupCampaigns.id, title: cleanupCampaigns.title, status: cleanupCampaigns.status, cleanupId: cleanupCampaigns.cleanupId })
      .from(cleanupCampaigns).where(and(eq(cleanupCampaigns.teamId, input.teamId), input.cursor ? sql`${cleanupCampaigns.id} > ${input.cursor}` : undefined)).orderBy(asc(cleanupCampaigns.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  forCleanup: protectedProcedure.input(z.object({ cleanupId: id, accountId: id })).query(async ({ ctx, input }) => {
    const [cleanup] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, input.cleanupId));
    if (!cleanup?.teamId) fail("BAD_REQUEST", "campaign_team_cleanup");
    await assertTeamOrganizer(ctx.db, cleanup.teamId, ctx.user.id);
    return (await ctx.db.select({ id: cleanupCampaigns.id }).from(cleanupCampaigns).where(eq(cleanupCampaigns.cleanupId, input.cleanupId)))[0] ?? null;
  }),
  get: publicProcedure.input(z.object({ id, accountId: id.nullable().default(null) })).query(async ({ ctx, input }) => {
    const c = await load(ctx.db, input.id);
    const user = await ctx.getUser();
    const [membership] = user && !user.banned ? await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, c.teamId), eq(teamMembers.userId, user.id), eq(teamMembers.status, "active"))) : [];
    const [team] = await ctx.db.select().from(teams).where(eq(teams.id, c.teamId));
    const canManage = Boolean(user && !user.banned && membership && (membership.role === "organizer" || team?.ownerId === user.id));
    const privateAccess = Boolean(user && !user.banned && (user.role === "admin" || user.id === c.createdBy || canManage));
    if (c.status !== "approved" && !privateAccess) fail("NOT_FOUND", "not_found");
    const [cleanup] = await ctx.db.select({ id: cleanups.id, title: cleanups.title, startsAt: cleanups.startsAt, status: cleanups.status,
      organizerId: cleanups.organizerId }).from(cleanups).where(eq(cleanups.id, c.cleanupId));
    const [attendance] = user ? await ctx.db.all<{ user_id: string }>(sql`SELECT user_id FROM cleanup_participants WHERE cleanup_id = ${c.cleanupId} AND user_id = ${user.id}`) : [];
    return { id: c.id, teamId: c.teamId, title: c.title, description: c.description, completionCriteria: c.completionCriteria,
      currency: c.currency, expenseMinor: c.expenseMinor, compensationMinor: c.compensationMinor, status: c.status, version: c.version,
      budget: c.budget.map(i => ({ ...i, recipient: privateAccess ? i.recipient : null })), history: privateAccess ? c.history : [],
      cleanup, teamName: team?.name ?? "", canManage,
      canReview: Boolean(user && !user.banned && user.role === "admin" && user.id !== c.createdBy && user.id !== cleanup?.organizerId && user.id !== team?.ownerId && !membership && !attendance),
      reviewBlocked: Boolean(user && !user.banned && user.role === "admin" && (user.id === c.createdBy || user.id === cleanup?.organizerId || user.id === team?.ownerId || membership || attendance)),
      paymentsEnabled: false as const };
  }),
  create: protectedProcedure.input(content.extend({ cleanupId: id })).mutation(async ({ ctx, input }) => {
    const [cleanup] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, input.cleanupId));
    if (!cleanup?.teamId) fail("BAD_REQUEST", "campaign_team_cleanup");
    await assertTeamOrganizer(ctx.db, cleanup.teamId, ctx.user.id);
    const total = totals(input.budget); const campaignId = nanoid();
    await ctx.db.run(sql`INSERT INTO cleanup_campaigns
      (id, cleanup_id, team_id, created_by, title, description, completion_criteria, budget, expense_minor, compensation_minor, history)
      SELECT ${campaignId}, ${cleanup.id}, ${cleanup.teamId}, ${ctx.user.id}, ${input.title}, ${input.description}, ${input.completionCriteria},
      ${JSON.stringify(input.budget)}, ${total.expenseMinor}, ${total.compensationMinor}, ${JSON.stringify([entry(1, "created", ctx.user.id, "", { title: input.title, description: input.description, completionCriteria: input.completionCriteria, budget: input.budget })])}
      WHERE ${organizerGuard(cleanup.teamId, ctx.user.id)} AND ${plannedGuard(cleanup.id, cleanup.teamId)}
      ON CONFLICT(cleanup_id) DO NOTHING`);
    const [created] = await ctx.db.select({ id: cleanupCampaigns.id }).from(cleanupCampaigns).where(eq(cleanupCampaigns.cleanupId, cleanup.id));
    if (!created) fail("CONFLICT", "campaign_planned_only");
    return created;
  }),
  update: protectedProcedure.input(content.merge(revision)).mutation(async ({ ctx, input }) => {
    const c = await load(ctx.db, input.id); await assertTeamOrganizer(ctx.db, c.teamId, ctx.user.id);
    if (c.status !== "draft" && c.status !== "rejected") fail("CONFLICT", "campaign_locked");
    const { id: _, version: __, ...values } = input;
    return change(ctx.db, c, input.version, ctx.user.id, "edited", { ...values, ...totals(input.budget), status: "draft" }, organizerGuard(c.teamId, ctx.user.id));
  }),
  submit: protectedProcedure.input(revision).mutation(async ({ ctx, input }) => {
    const c = await load(ctx.db, input.id); await assertTeamOrganizer(ctx.db, c.teamId, ctx.user.id);
    if (c.status !== "draft" && c.status !== "rejected") fail("CONFLICT", "campaign_changed");
    const result = await change(ctx.db, c, input.version, ctx.user.id, "submitted", { status: "submitted" }, sql`${organizerGuard(c.teamId, ctx.user.id)} AND ${plannedGuard(c.cleanupId, c.teamId)}`);
    notifyAdminsCampaignSubmitted(ctx, c.id, ctx.user.id);
    return result;
  }),
  withdraw: protectedProcedure.input(revision.extend({ note: z.string().trim().min(5).max(500) })).mutation(async ({ ctx, input }) => {
    const c = await load(ctx.db, input.id); await assertTeamOrganizer(ctx.db, c.teamId, ctx.user.id);
    if (c.status === "withdrawn") fail("CONFLICT", "campaign_changed");
    return change(ctx.db, c, input.version, ctx.user.id, "withdrawn", { status: "withdrawn" }, organizerGuard(c.teamId, ctx.user.id), input.note);
  }),
  reviewQueue: adminProcedure.input(z.object({ cursor: id.optional() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select({ id: cleanupCampaigns.id, title: cleanupCampaigns.title, teamId: cleanupCampaigns.teamId })
      .from(cleanupCampaigns).where(and(eq(cleanupCampaigns.status, "submitted"), input.cursor ? sql`${cleanupCampaigns.id} > ${input.cursor}` : undefined))
      .orderBy(asc(cleanupCampaigns.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),
  review: adminProcedure.input(revision.extend({ decision: z.enum(["approved", "rejected"]), note: z.string().trim().min(5).max(500) })).mutation(async ({ ctx, input }) => {
    const c = await load(ctx.db, input.id);
    if (c.status !== "submitted") fail("CONFLICT", "campaign_changed");
    // Recheck reviewer independence and cleanup eligibility inside the write.
    const independent = await ctx.db.get<{ ok: number }>(sql`SELECT CASE WHEN ${independentGuard(c, ctx.user.id)} THEN 1 ELSE 0 END AS ok`);
    if (!independent?.ok) fail("FORBIDDEN", "campaign_own_review");
    const result = await change(ctx.db, c, input.version, ctx.user.id, input.decision, { status: input.decision },
      sql`${independentGuard(c, ctx.user.id)} AND ${input.decision === "approved" ? plannedGuard(c.cleanupId, c.teamId) : sql`1=1`}`, input.note);
    notifyCampaignReviewed(ctx, c.id, ctx.user.id);
    return result;
  }),
});
