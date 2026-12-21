import { campaignClaims, claimReceipts, cleanupCampaigns, cleanups, photos, users, type ClaimAllocation } from "@lakay/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import { adminProcedure, fail, protectedProcedure, router } from "../lib/trpc";
import { notifyAdminsClaimSubmitted, notifyClaimReviewed } from "../services/notices";
import { assertTeamOrganizer } from "../services/teams";
import { canReadClaim, claimHistory, claimIndependentGuard, claimOrganizerGuard, claimReadGuard, loadClaim, recipientsGuard, updateClaim, verifiedClaimGuard } from "../services/claims";

const id = z.string().min(1).max(64);
const allocation = z.object({ userId: id, kind: z.enum(["individual", "team"]), amountMinor: z.number().int().min(1).max(100_000_000) });
const content = z.object({ description: z.string().trim().min(10).max(1500), allocations: z.array(allocation).min(1).max(20) });
const revision = z.object({ id, version: z.number().int().positive() });
function sum(allocations: ClaimAllocation[]) {
  if (new Set(allocations.map(a => a.userId)).size !== allocations.length) fail("BAD_REQUEST", "claim_duplicate_recipient");
  return allocations.reduce((n, a) => n + a.amountMinor, 0);
}
async function campaign(db: Parameters<typeof loadClaim>[0], campaignId: string) {
  const [c] = await db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, campaignId));
  if (!c) fail("NOT_FOUND", "not_found");
  return c;
}
function approvedCampaign(c: Awaited<ReturnType<typeof campaign>>) { if (c.status !== "approved") fail("CONFLICT", "claim_campaign_required"); }
function account(actual: string, expected: string) { if (actual !== expected) fail("FORBIDDEN", "forbidden"); }
export const claimsRouter = router({
  mine: protectedProcedure.input(z.object({ accountId: id, cursor: id.optional() })).query(async ({ctx,input}) => {
    account(ctx.user.id,input.accountId);
    const rows=await ctx.db.select({ id:campaignClaims.id,description:campaignClaims.description,status:campaignClaims.status,
      requestedMinor:campaignClaims.requestedMinor,approvedMinor:campaignClaims.approvedMinor,campaignTitle:cleanupCampaigns.title })
      .from(campaignClaims).innerJoin(cleanupCampaigns,eq(campaignClaims.campaignId,cleanupCampaigns.id))
      .where(sql`(${campaignClaims.createdBy}=${ctx.user.id} OR EXISTS (SELECT 1 FROM json_each(${campaignClaims.allocations}) a WHERE json_extract(a.value,'$.userId')=${ctx.user.id}))
        AND ${input.cursor ? sql`${campaignClaims.id}>${input.cursor}` : sql`1=1`}`)
      .orderBy(asc(campaignClaims.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20 ? rows[19]!.id:null};
  }),
  forCampaign: protectedProcedure.input(z.object({ campaignId: id, accountId: id })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    return ctx.db.select({ id: campaignClaims.id, budgetIndex: campaignClaims.budgetIndex, status: campaignClaims.status,
      requestedMinor: campaignClaims.requestedMinor, approvedMinor: campaignClaims.approvedMinor }).from(campaignClaims)
      .where(and(eq(campaignClaims.campaignId, input.campaignId), claimReadGuard(ctx.user))).orderBy(asc(campaignClaims.budgetIndex));
  }),
  candidates: protectedProcedure.input(z.object({ campaignId: id, accountId: id, search: z.string().trim().max(80).default("") })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    const c = await campaign(ctx.db, input.campaignId); await assertTeamOrganizer(ctx.db, c.teamId, ctx.user.id);
    return ctx.db.all<{ id: string; name: string }>(sql`SELECT u.id, u.name FROM users u WHERE COALESCE(u.banned,0)=0
      AND u.name LIKE ${'%' + input.search + '%'} AND (EXISTS (SELECT 1 FROM team_members m WHERE m.team_id=${c.teamId} AND m.user_id=u.id AND m.status='active')
      OR EXISTS (SELECT 1 FROM cleanup_participants p WHERE p.cleanup_id=${c.cleanupId} AND p.user_id=u.id AND p.confirmed_at IS NOT NULL)
      OR u.id=(SELECT organizer_id FROM cleanups WHERE id=${c.cleanupId})) ORDER BY u.name, u.id LIMIT 30`);
  }),
  get: protectedProcedure.input(z.object({ id, accountId: id })).query(async ({ ctx, input }) => {
    account(ctx.user.id, input.accountId);
    const { claim, campaign: c } = await loadClaim(ctx.db, input.id);
    if (!await canReadClaim(ctx.db, claim, ctx.user)) fail("NOT_FOUND", "not_found");
    const [cleanup] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, c.cleanupId));
    const photoIds = [cleanup?.beforePhotoId, cleanup?.afterPhotoId].filter((v): v is string => Boolean(v));
    const images = photoIds.length ? await ctx.db.select({ id: photos.id, key: photos.key }).from(photos).where(inArray(photos.id, photoIds)) : [];
    const receipts = await ctx.db.select({ id: claimReceipts.id, createdAt: claimReceipts.createdAt }).from(claimReceipts).where(eq(claimReceipts.claimId, claim.id));
    const recipientRows = await ctx.db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, claim.allocations.map(a => a.userId)));
    const canManage = Boolean(await ctx.db.get(sql`SELECT 1 WHERE ${claimOrganizerGuard(c.teamId, ctx.user.id)}`));
    const independent = Boolean(await ctx.db.get(sql`SELECT 1 WHERE ${claimIndependentGuard(claim, c, ctx.user.id)}`));
    const evidenceReady = Boolean(await ctx.db.get(sql`SELECT 1 WHERE ${verifiedClaimGuard(c)}`));
    return { ...claim, campaignTitle: c.title, campaignStatus: c.status, line: c.budget[claim.budgetIndex]!, currency: c.currency,
      recipientNames: Object.fromEntries(recipientRows.map(u => [u.id, u.name])), receipts,
      cleanup: cleanup ? { id: cleanup.id, title: cleanup.title, status: cleanup.status, disposal: cleanup.disposal,
        beforeUrl: images.find(p => p.id === cleanup.beforePhotoId)?.key ? mediaUrl(ctx.config, images.find(p => p.id === cleanup.beforePhotoId)!.key) : null,
        afterUrl: images.find(p => p.id === cleanup.afterPhotoId)?.key ? mediaUrl(ctx.config, images.find(p => p.id === cleanup.afterPhotoId)!.key) : null } : null,
      canManage, canReview: ctx.user.role === 'admin' && independent, reviewBlocked: ctx.user.role === 'admin' && !independent,
      evidenceReady, paymentsEnabled: false as const };
  }),
  create: protectedProcedure.input(content.extend({ campaignId: id, budgetIndex: z.number().int().min(0).max(19) })).mutation(async ({ ctx, input }) => {
    const c = await campaign(ctx.db, input.campaignId); await assertTeamOrganizer(ctx.db, c.teamId, ctx.user.id); approvedCampaign(c);
    const line = c.budget[input.budgetIndex]; if (!line) fail("BAD_REQUEST", "claim_budget_invalid");
    const requested = sum(input.allocations); if (requested > line.amountMinor) fail("BAD_REQUEST", "claim_over_budget");
    // Draft recipients must already be members/attendees; attendance is checked again at submission.
    const eligible = recipientsGuard(c, input.allocations, false);
    const claimId = nanoid();
    await ctx.db.run(sql`INSERT INTO campaign_claims (id,campaign_id,budget_index,created_by,description,allocations,requested_minor,history)
      SELECT ${claimId},${c.id},${input.budgetIndex},${ctx.user.id},${input.description},${JSON.stringify(input.allocations)},${requested},
      ${JSON.stringify([claimHistory(1,ctx.user.id,'created','',{ allocations: input.allocations,description:input.description })])}
      WHERE ${claimOrganizerGuard(c.teamId,ctx.user.id)} AND ${eligible}
      AND EXISTS (SELECT 1 FROM cleanup_campaigns WHERE id=${c.id} AND status='approved' AND version=${c.version})
      ON CONFLICT(campaign_id,budget_index) DO NOTHING`);
    const [row] = await ctx.db.select({ id: campaignClaims.id }).from(campaignClaims).where(and(eq(campaignClaims.campaignId,c.id),eq(campaignClaims.budgetIndex,input.budgetIndex)));
    if (!row) fail("CONFLICT", "claim_recipient_invalid");
    return row;
  }),
  update: protectedProcedure.input(content.merge(revision)).mutation(async ({ ctx,input }) => {
    const { claim,campaign:c } = await loadClaim(ctx.db,input.id); await assertTeamOrganizer(ctx.db,c.teamId,ctx.user.id); approvedCampaign(c);
    if (!['draft','rejected'].includes(claim.status)) fail("CONFLICT","claim_locked");
    const requested = sum(input.allocations); if (requested > c.budget[claim.budgetIndex]!.amountMinor) fail("BAD_REQUEST","claim_over_budget");
    return updateClaim(ctx.db,claim,input.version,ctx.user.id,'edited',{ description:input.description,allocations:input.allocations,requestedMinor:requested,status:'draft' },
      sql`${claimOrganizerGuard(c.teamId,ctx.user.id)} AND ${recipientsGuard(c,input.allocations,false)} AND EXISTS (SELECT 1 FROM cleanup_campaigns WHERE id=${c.id} AND status='approved')`);
  }),
  submit: protectedProcedure.input(revision).mutation(async ({ ctx,input }) => {
    const { claim,campaign:c } = await loadClaim(ctx.db,input.id); await assertTeamOrganizer(ctx.db,c.teamId,ctx.user.id); approvedCampaign(c);
    if (!['draft','rejected'].includes(claim.status)) fail("CONFLICT","claim_changed");
    const expense = c.budget[claim.budgetIndex]!.category === 'expense';
    if (expense && !await ctx.db.get(sql`SELECT id FROM claim_receipts WHERE claim_id=${claim.id} LIMIT 1`)) fail("BAD_REQUEST","claim_receipt_required");
    if (!await ctx.db.get(sql`SELECT 1 WHERE ${verifiedClaimGuard(c)}`)) fail("CONFLICT","claim_evidence_required");
    const result = await updateClaim(ctx.db,claim,input.version,ctx.user.id,'submitted',{status:'submitted'},
      sql`${claimOrganizerGuard(c.teamId,ctx.user.id)} AND ${verifiedClaimGuard(c)} AND ${recipientsGuard(c,claim.allocations,!expense)}
      AND (${!expense} OR EXISTS (SELECT 1 FROM claim_receipts WHERE claim_id=${claim.id}))`);
    notifyAdminsClaimSubmitted(ctx,claim.id,ctx.user.id);
    return result;
  }),
  reviewQueue: adminProcedure.input(z.object({ accountId:id,cursor:id.optional() })).query(async ({ctx,input}) => {
    account(ctx.user.id,input.accountId);
    const rows = await ctx.db.select({id:campaignClaims.id,campaignId:campaignClaims.campaignId,requestedMinor:campaignClaims.requestedMinor,
      campaignTitle:cleanupCampaigns.title,lineLabel:sql<string>`json_extract(${cleanupCampaigns.budget}, '$[' || ${campaignClaims.budgetIndex} || '].label')`})
      .from(campaignClaims).innerJoin(cleanupCampaigns,eq(campaignClaims.campaignId,cleanupCampaigns.id)).where(and(eq(campaignClaims.status,'submitted'),input.cursor ? sql`${campaignClaims.id}>${input.cursor}`:undefined)).orderBy(asc(campaignClaims.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20 ? rows[19]!.id:null};
  }),
  review: adminProcedure.input(revision.extend({decision:z.enum(['approved','rejected']),note:z.string().trim().min(10).max(700),
    amounts:z.array(z.object({userId:id,amountMinor:z.number().int().min(0).max(100_000_000)})).max(20).optional()})).mutation(async ({ctx,input}) => {
    const {claim,campaign:c}=await loadClaim(ctx.db,input.id);
    if(claim.status!=='submitted') fail("CONFLICT","claim_changed");
    if(!await ctx.db.get(sql`SELECT 1 WHERE ${claimIndependentGuard(claim,c,ctx.user.id)}`)) fail("FORBIDDEN","claim_own_review");
    let approvedAllocations:ClaimAllocation[]=[];
    if(input.decision==='approved') {
      const amounts=input.amounts ?? claim.allocations;
      if(amounts.length!==claim.allocations.length || new Set(amounts.map(a=>a.userId)).size!==amounts.length) fail("BAD_REQUEST","claim_approval_invalid");
      approvedAllocations=claim.allocations.map(a=>{
        const approved=amounts.find(b=>b.userId===a.userId);
        if(!approved || approved.amountMinor>a.amountMinor) fail("BAD_REQUEST","claim_approval_invalid");
        return {...a,amountMinor:approved.amountMinor};
      });
      if(sum(approvedAllocations)<=0) fail("BAD_REQUEST","claim_approval_invalid");
    }
    const expense=c.budget[claim.budgetIndex]!.category==='expense';
    const result = await updateClaim(ctx.db,claim,input.version,ctx.user.id,input.decision,{status:input.decision,approvedAllocations,approvedMinor:sum(approvedAllocations)},
      sql`${claimIndependentGuard(claim,c,ctx.user.id)} AND ${input.decision==='approved'
        ? sql`${verifiedClaimGuard(c)} AND ${recipientsGuard(c,claim.allocations,!expense)} AND (${!expense} OR EXISTS (SELECT 1 FROM claim_receipts WHERE claim_id=${claim.id}))`
        : sql`1=1`}`,input.note);
    notifyClaimReviewed(ctx,claim.id,ctx.user.id);
    return result;
  }),
});
