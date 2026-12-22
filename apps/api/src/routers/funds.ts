import { campaignClaims, cleanupCampaigns, fundContributions, manualPayouts, paymentProofs, users } from "@lakay/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { adminProcedure, protectedProcedure, publicProcedure, fail, router } from "../lib/trpc";
import { notifyFundPayoutSent } from "../services/notices";
import { assertNoTransfer } from "../services/payouts";
import { assertTeamOrganizer } from "../services/teams";
import { canReadClaim, loadClaim, verifiedClaimGuard } from "../services/claims";
import { availableFunds, fundBalance, fundHistory, fundScope, isUniqueConflict, loadPayout, referenceKey, remainingAllocation } from "../services/funds";

const id=z.string().min(1).max(64), version=z.number().int().positive(), amount=z.number().int().min(1).max(100_000_000);
const method=z.enum(['cash','bank','mobile_money','other']);
const reference=z.string().trim().min(3).max(120).refine(v=>referenceKey(v).length>=3,'fund_reference_invalid');
const provider=z.string().trim().min(2).max(60).refine(v=>referenceKey(v).length>=2,'fund_reference_invalid');
const past=z.number().int().min(Date.UTC(2020,0,1)).refine(v=>v<=Date.now(),'fund_date_invalid');
const revision=z.object({id,version});
const accountInput=z.object({campaignId:id.nullable(),accountId:id});
function current(actual:number,expected:number) { if(actual!==expected) fail('CONFLICT','fund_changed'); }
function account(userId:string,input:string) { if(userId!==input) fail('FORBIDDEN','forbidden'); }
async function campaign(db:Parameters<typeof loadClaim>[0], campaignId:string) {
  const [c]=await db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id,campaignId));
  if(!c) fail('NOT_FOUND','not_found'); return c;
}
async function readAccount(ctx:{db:Parameters<typeof loadClaim>[0];user:{id:string;role:string}},campaignId:string|null) {
  if(campaignId) { const c=await campaign(ctx.db,campaignId); if(ctx.user.role!=='admin') await assertTeamOrganizer(ctx.db,c.teamId,ctx.user.id); return c.title; }
  if(ctx.user.role!=='admin') fail('FORBIDDEN','Admin only'); return null;
}
export const fundsRouter=router({
  publicBalance:publicProcedure.input(z.object({campaignId:id})).query(async({ctx,input})=>{
    const c=await campaign(ctx.db,input.campaignId); if(c.status!=='approved') fail('NOT_FOUND','not_found');
    return fundBalance(ctx.db,c.id);
  }),
  account:protectedProcedure.input(accountInput).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId); const title=await readAccount(ctx,input.campaignId);
    return {title,campaignStatus:input.campaignId?(await campaign(ctx.db,input.campaignId)).status:null,isAdmin:ctx.user.role==='admin',...await fundBalance(ctx.db,input.campaignId)};
  }),
  accounts:adminProcedure.input(z.object({accountId:id,search:z.string().trim().max(80).default(''),cursor:id.optional()})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId);
    const rows=await ctx.db.select({id:cleanupCampaigns.id,title:cleanupCampaigns.title,status:cleanupCampaigns.status}).from(cleanupCampaigns)
      .where(and(sql`${cleanupCampaigns.title} LIKE ${'%'+input.search+'%'}`,input.cursor?sql`${cleanupCampaigns.id}>${input.cursor}`:undefined))
      .orderBy(asc(cleanupCampaigns.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  contributions:adminProcedure.input(accountInput.extend({cursor:id.optional()})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId); await readAccount(ctx,input.campaignId);
    const rows=await ctx.db.select().from(fundContributions).where(and(fundScope(sql`${fundContributions.campaignId}`,input.campaignId),input.cursor?sql`${fundContributions.id}>${input.cursor}`:undefined))
      .orderBy(asc(fundContributions.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  recordContribution:adminProcedure.input(z.object({campaignId:id.nullable(),clientId:z.string().min(8).max(64),amountMinor:amount,donorName:z.string().trim().max(80).default(''),
    method,provider,reference,receivedAt:past,note:z.string().trim().min(5).max(700)})).mutation(async({ctx,input})=>{
    const prior=await ctx.db.get<{id:string;campaign_id:string|null;amount_minor:number;method:string;provider_key:string;reference_key:string;received_at:number}>(sql`SELECT * FROM fund_contributions WHERE recorded_by=${ctx.user.id} AND client_id=${input.clientId}`);
    if(prior) { if(prior.campaign_id!==input.campaignId||prior.amount_minor!==input.amountMinor||prior.method!==input.method||prior.provider_key!==referenceKey(input.provider)||prior.reference_key!==referenceKey(input.reference)||prior.received_at!==input.receivedAt) fail('CONFLICT','fund_changed'); return {id:prior.id}; }
    if(input.campaignId && (await campaign(ctx.db,input.campaignId)).status!=='approved') fail('CONFLICT','fund_campaign_required');
    const entryId=nanoid(); const providerKey=referenceKey(input.provider),refKey=referenceKey(input.reference);
    try {
      await ctx.db.run(sql`INSERT INTO fund_contributions
        (id,campaign_id,recorded_by,client_id,amount_minor,donor_name,method,provider,provider_key,reference,reference_key,received_at,history)
        SELECT ${entryId},${input.campaignId},${ctx.user.id},${input.clientId},${input.amountMinor},${input.donorName},${input.method},${input.provider},${providerKey},${input.reference},${refKey},${input.receivedAt},
        ${JSON.stringify([fundHistory(1,ctx.user.id,'recorded',input.note)])}
        WHERE (${input.campaignId} IS NULL OR EXISTS (SELECT 1 FROM cleanup_campaigns WHERE id=${input.campaignId} AND status='approved'))
        AND NOT EXISTS (SELECT 1 FROM manual_payouts WHERE method=${input.method} AND provider_key=${providerKey} AND reference_key=${refKey})
        ON CONFLICT(recorded_by,client_id) DO NOTHING`);
    } catch(e) { if(isUniqueConflict(e)) fail('CONFLICT','fund_duplicate_reference'); throw e; }
    const [row]=await ctx.db.select().from(fundContributions).where(and(eq(fundContributions.recordedBy,ctx.user.id),eq(fundContributions.clientId,input.clientId)));
    if(!row) fail('CONFLICT','fund_duplicate_reference');
    if(row.campaignId!==input.campaignId||row.amountMinor!==input.amountMinor||row.method!==input.method||row.providerKey!==providerKey||row.referenceKey!==refKey||row.receivedAt.getTime()!==input.receivedAt) fail('CONFLICT','fund_changed');
    return {id:row.id};
  }),
  reverseContribution:adminProcedure.input(revision.extend({note:z.string().trim().min(10).max(700)})).mutation(async({ctx,input})=>{
    const [c]=await ctx.db.select().from(fundContributions).where(eq(fundContributions.id,input.id));
    if(!c) fail('NOT_FOUND','not_found'); current(c.version,input.version);
    const result=await ctx.db.update(fundContributions).set({status:'reversed',version:input.version+1,history:[...c.history,fundHistory(input.version+1,ctx.user.id,'reversed',input.note)]})
      .where(and(eq(fundContributions.id,c.id),eq(fundContributions.version,input.version),eq(fundContributions.status,'recorded'),sql`${availableFunds(c.campaignId)}>=${c.amountMinor}`)).returning({id:fundContributions.id});
    if(!result.length) fail('CONFLICT','fund_reversal_unavailable'); return result[0]!;
  }),
  payouts:protectedProcedure.input(accountInput.extend({cursor:id.optional()})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId); await readAccount(ctx,input.campaignId);
    const rows=await ctx.db.select({id:manualPayouts.id,claimId:manualPayouts.claimId,recipientId:manualPayouts.recipientId,recipientName:users.name,
      amountMinor:manualPayouts.amountMinor,status:manualPayouts.status,paidAt:manualPayouts.paidAt}).from(manualPayouts).innerJoin(users,eq(users.id,manualPayouts.recipientId))
      .where(and(fundScope(sql`${manualPayouts.campaignId}`,input.campaignId),input.cursor?sql`${manualPayouts.id}>${input.cursor}`:undefined)).orderBy(asc(manualPayouts.id)).limit(21);
    return {items:rows.slice(0,20).map(p=>({...p,canOpen:ctx.user.role==='admin'||p.recipientId===ctx.user.id})),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  forClaim:protectedProcedure.input(z.object({claimId:id,accountId:id,cursor:id.optional()})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId); const {claim,campaign:c}=await loadClaim(ctx.db,input.claimId);
    if(!await canReadClaim(ctx.db,claim,ctx.user)) fail('NOT_FOUND','not_found');
    const totals=await ctx.db.all<{recipient_id:string;total:number}>(sql`SELECT recipient_id,SUM(amount_minor) AS total FROM manual_payouts WHERE claim_id=${claim.id} AND status!='cancelled' GROUP BY recipient_id`);
    const payouts=await ctx.db.select({id:manualPayouts.id,recipientId:manualPayouts.recipientId,amountMinor:manualPayouts.amountMinor,status:manualPayouts.status}).from(manualPayouts)
      .where(and(eq(manualPayouts.claimId,claim.id),sql`(${ctx.user.role}='admin' OR ${claim.createdBy}=${ctx.user.id} OR ${manualPayouts.recipientId}=${ctx.user.id})`,input.cursor?sql`${manualPayouts.id}>${input.cursor}`:undefined))
      .orderBy(asc(manualPayouts.id)).limit(21);
    return {isAdmin:ctx.user.role==='admin',balance:await fundBalance(ctx.db,c.id),allocations:claim.approvedAllocations.map(a=>({...a,
      remainingMinor:a.amountMinor-(totals.find(p=>p.recipient_id===a.userId)?.total??0)})),
      payouts:payouts.slice(0,20).map(p=>({...p,canOpen:ctx.user.role==='admin'||p.recipientId===ctx.user.id})),nextCursor:payouts.length>20?payouts[19]!.id:null};
  }),
  reservePayout:adminProcedure.input(z.object({claimId:id,recipientId:id,amountMinor:amount,clientId:z.string().min(8).max(64),note:z.string().trim().min(5).max(700)})).mutation(async({ctx,input})=>{
    const prior=await ctx.db.get<{id:string;claim_id:string;recipient_id:string;amount_minor:number}>(sql`SELECT * FROM manual_payouts WHERE recorded_by=${ctx.user.id} AND client_id=${input.clientId}`);
    if(prior) { if(prior.claim_id!==input.claimId||prior.recipient_id!==input.recipientId||prior.amount_minor!==input.amountMinor) fail('CONFLICT','fund_changed'); return {id:prior.id}; }
    if(input.recipientId===ctx.user.id) fail('FORBIDDEN','fund_self_payout');
    const {claim,campaign:c}=await loadClaim(ctx.db,input.claimId); const payoutId=nanoid();
    await ctx.db.run(sql`INSERT INTO manual_payouts (id,campaign_id,claim_id,recipient_id,recorded_by,client_id,amount_minor,history)
      SELECT ${payoutId},${c.id},${claim.id},${input.recipientId},${ctx.user.id},${input.clientId},${input.amountMinor},${JSON.stringify([fundHistory(1,ctx.user.id,'reserved',input.note)])}
      WHERE EXISTS (SELECT 1 FROM campaign_claims WHERE id=${claim.id} AND status='approved') AND ${verifiedClaimGuard(c)}
      AND EXISTS (SELECT 1 FROM users WHERE id=${input.recipientId} AND COALESCE(banned,0)=0)
      AND ${availableFunds(c.id)}>=${input.amountMinor} AND ${remainingAllocation(claim.id,input.recipientId)}>=${input.amountMinor}
      ON CONFLICT(recorded_by,client_id) DO NOTHING`);
    const [row]=await ctx.db.select().from(manualPayouts).where(and(eq(manualPayouts.recordedBy,ctx.user.id),eq(manualPayouts.clientId,input.clientId)));
    if(!row) fail('CONFLICT','fund_insufficient');
    if(row.claimId!==input.claimId||row.recipientId!==input.recipientId||row.amountMinor!==input.amountMinor) fail('CONFLICT','fund_changed');
    return {id:row.id};
  }),
  getPayout:protectedProcedure.input(z.object({id,accountId:id})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId); const p=await loadPayout(ctx.db,input.id);
    if(ctx.user.role!=='admin'&&p.recipientId!==ctx.user.id) fail('NOT_FOUND','not_found');
    const {claim,campaign:c}=await loadClaim(ctx.db,p.claimId); const [recipient]=await ctx.db.select({name:users.name}).from(users).where(eq(users.id,p.recipientId));
    const proofs=await ctx.db.select({id:paymentProofs.id}).from(paymentProofs).where(eq(paymentProofs.payoutId,p.id));
    return {...p,recipientKind:claim.approvedAllocations.find(a=>a.userId===p.recipientId)?.kind??'individual',recipientName:recipient!.name,campaignTitle:c.title,lineLabel:c.budget[claim.budgetIndex]!.label,proofs,
      isAdmin:ctx.user.role==='admin',isRecipient:p.recipientId===ctx.user.id,campaignStatus:c.status,transfersEnabled:false as const};
  }),
  mine:protectedProcedure.input(z.object({accountId:id,cursor:id.optional()})).query(async({ctx,input})=>{
    account(ctx.user.id,input.accountId);
    const rows=await ctx.db.select({id:manualPayouts.id,amountMinor:manualPayouts.amountMinor,status:manualPayouts.status,campaignTitle:cleanupCampaigns.title})
      .from(manualPayouts).innerJoin(cleanupCampaigns,eq(cleanupCampaigns.id,manualPayouts.campaignId))
      .where(and(eq(manualPayouts.recipientId,ctx.user.id),input.cursor?sql`${manualPayouts.id}>${input.cursor}`:undefined)).orderBy(asc(manualPayouts.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  cancelPayout:adminProcedure.input(revision.extend({note:z.string().trim().min(10).max(700)})).mutation(async({ctx,input})=>{
    const p=await loadPayout(ctx.db,input.id); current(p.version,input.version); await assertNoTransfer(ctx.db,'fund',p.id);
    const rows=await ctx.db.update(manualPayouts).set({status:'cancelled',version:input.version+1,history:[...p.history,fundHistory(input.version+1,ctx.user.id,'cancelled',input.note)]})
      .where(and(eq(manualPayouts.id,p.id),eq(manualPayouts.version,input.version),eq(manualPayouts.status,'draft'))).returning({id:manualPayouts.id});
    if(!rows.length) fail('CONFLICT','fund_changed'); return rows[0]!;
  }),
  markSent:adminProcedure.input(revision.extend({method,provider,reference,paidAt:past,note:z.string().trim().min(10).max(700)})).mutation(async({ctx,input})=>{
    const p=await loadPayout(ctx.db,input.id),providerKey=referenceKey(input.provider),refKey=referenceKey(input.reference);
    if(p.status!=='draft'&&p.status!=='cancelled'&&p.method===input.method&&p.providerKey===providerKey&&p.referenceKey===refKey&&p.paidAt?.getTime()===input.paidAt) return {id:p.id};
    current(p.version,input.version); await assertNoTransfer(ctx.db,'fund',p.id);
    if(p.recipientId===ctx.user.id) fail('FORBIDDEN','fund_self_payout');
    if(!await ctx.db.get(sql`SELECT id FROM payment_proofs WHERE payout_id=${p.id} LIMIT 1`)) fail('BAD_REQUEST','fund_proof_required');
    try {
      const rows=await ctx.db.update(manualPayouts).set({status:'sent',method:input.method,provider:input.provider,providerKey,reference:input.reference,referenceKey:refKey,paidAt:new Date(input.paidAt),version:input.version+1,
        history:[...p.history,fundHistory(input.version+1,ctx.user.id,'sent',input.note)]})
        .where(and(eq(manualPayouts.id,p.id),eq(manualPayouts.version,input.version),eq(manualPayouts.status,'draft'),sql`EXISTS (SELECT 1 FROM payment_proofs WHERE payout_id=${p.id})
          AND NOT EXISTS (SELECT 1 FROM fund_contributions WHERE method=${input.method} AND provider_key=${providerKey} AND reference_key=${refKey} AND status='recorded')`)).returning({id:manualPayouts.id});
      if(!rows.length) fail('CONFLICT','fund_changed'); notifyFundPayoutSent(ctx,p.id,ctx.user.id); return rows[0]!;
    } catch(e) {if(isUniqueConflict(e)) fail('CONFLICT','fund_duplicate_reference');throw e;}
  }),
  respond:protectedProcedure.input(revision.extend({decision:z.enum(['confirmed','disputed']),note:z.string().trim().max(700).default('')})).mutation(async({ctx,input})=>{
    const p=await loadPayout(ctx.db,input.id); current(p.version,input.version); if(p.recipientId!==ctx.user.id) fail('FORBIDDEN','fund_recipient_only');
    if(input.decision==='disputed'&&input.note.length<10 || p.status==='disputed'&&input.decision==='confirmed'&&input.note.length<10) fail('BAD_REQUEST','fund_note_required');
    if(p.history.filter(h=>h.action==='disputed').length>=50&&input.decision==='disputed') fail('TOO_MANY_REQUESTS','fund_history_limit');
    const rows=await ctx.db.update(manualPayouts).set({status:input.decision,version:input.version+1,history:[...p.history,fundHistory(input.version+1,ctx.user.id,input.decision,input.note)]})
      .where(and(eq(manualPayouts.id,p.id),eq(manualPayouts.version,input.version),sql`${manualPayouts.status} IN ('sent','confirmed','disputed')`,sql`${manualPayouts.status}!=${input.decision}`)).returning({id:manualPayouts.id});
    if(!rows.length) fail('CONFLICT','fund_changed'); return rows[0]!;
  }),
  addNote:adminProcedure.input(revision.extend({note:z.string().trim().min(10).max(700)})).mutation(async({ctx,input})=>{
    const p=await loadPayout(ctx.db,input.id);current(p.version,input.version);if(p.history.length>=190) fail('TOO_MANY_REQUESTS','fund_history_limit');
    const rows=await ctx.db.update(manualPayouts).set({version:input.version+1,history:[...p.history,fundHistory(input.version+1,ctx.user.id,'note',input.note)]})
      .where(and(eq(manualPayouts.id,p.id),eq(manualPayouts.version,input.version))).returning({id:manualPayouts.id});
    if(!rows.length) fail('CONFLICT','fund_changed');return rows[0]!;
  }),
});
