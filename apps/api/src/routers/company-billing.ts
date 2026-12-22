import { companyInvoices as invoices, companyPayments as payments, companyPickups as jobs, companyPayouts as payouts, companyDocuments as documents, collectionRequests as requests, collectionProviders as providers, users } from '@lakay/db';
import { COMPANY_FEE_BPS, billingPeriodEnd, invoiceWindows } from '@lakay/db/company-billing';
import { haitiDate, validDate } from '@lakay/db/recurrence';
import { distanceM } from '@lakay/db/rules';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { adminProcedure, protectedProcedure, router, fail } from '../lib/trpc';
import { notifyAdminsPaymentReported, notifyAdminsPayoutRequested, notifyCompanyPayoutChanged, notifyInvoiceChanged, notifyPaymentReviewed } from '../services/notices';
import { referenceKey, isUniqueConflict } from '../services/funds';
import { invoiceOpenForOnline, openInvoiceAttempt } from '../services/online-payments';
import { assertNoTransfer } from '../services/payouts';
import { autoRenewOf, runRenewals, setAutoRenew } from '../services/renewals';
import { availableCompany, billingEvent, canReadInvoice, companyBalance, current, documentIds, loadCompanyPayout, loadInvoice, loadPayment, loadPickup, providerReady } from '../services/company-billing';
const id=z.string().min(1).max(64),version=z.number().int().positive(),amount=z.number().int().min(1).max(100_000_000);
const revision=z.object({id,version}),account=z.object({accountId:id}),note=z.string().trim().min(10).max(700);
const method=z.enum(['cash','bank','mobile_money','other']);
const paymentFields={method,provider:z.string().trim().min(2).max(60).refine(v=>referenceKey(v).length>=2,'fund_reference_invalid'),reference:z.string().trim().min(3).max(120).refine(v=>referenceKey(v).length>=3,'fund_reference_invalid'),paidAt:z.number().int().min(Date.UTC(2020,0,1)).refine(v=>v<=Date.now(),'fund_date_invalid')};
function scoped(actual:string,input:string){if(actual!==input)fail('FORBIDDEN','forbidden');}
const independent=(userId:string,customerId:string,ownerId:string)=>{if(userId===customerId||userId===ownerId)fail('FORBIDDEN','billing_independent');};
const uniqueError=(e:unknown)=>{if(e instanceof Error&&/billing_(invoice|payment|pickup|payout|insufficient)/.test(e.message))fail('CONFLICT','billing_unavailable');if(isUniqueConflict(e)||e instanceof Error&&/billing_reference|billing_document/.test(e.message))fail('CONFLICT','billing_duplicate');throw e;};
export const companyBillingRouter=router({
  adminRequests:adminProcedure.input(account.extend({cursor:id.optional()})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);
    const rows=await ctx.db.select({id:requests.id,provider:requests.providerSnapshot,plan:requests.planSnapshot,startDate:requests.startDate,customerName:users.name}).from(requests).innerJoin(users,eq(users.id,requests.customerId))
      .where(and(eq(requests.status,'awaiting_payment'),input.cursor?gt(requests.id,input.cursor):undefined)).orderBy(asc(requests.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  forRequest:protectedProcedure.input(account.extend({requestId:id,cursor:id.optional()})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);
    const [r]=await ctx.db.select().from(requests).where(eq(requests.id,input.requestId));if(!r)fail('NOT_FOUND','not_found');
    const [p]=await ctx.db.select().from(providers).where(eq(providers.id,r.providerId));if(!p||!canReadInvoice(ctx.user,r,p))fail('NOT_FOUND','not_found');
    const rows=await ctx.db.select({id:invoices.id,status:invoices.status,periodStart:invoices.periodStart,periodEnd:invoices.periodEnd,grossMinor:invoices.grossMinor,companyMinor:invoices.companyMinor}).from(invoices)
      .where(and(eq(invoices.requestId,r.id),input.cursor?gt(invoices.id,input.cursor):undefined)).orderBy(asc(invoices.id)).limit(21);
    const [latestPaid]=await ctx.db.select({id:invoices.id,periodStart:invoices.periodStart,periodEnd:invoices.periodEnd}).from(invoices).where(and(eq(invoices.requestId,r.id),eq(invoices.status,'paid'))).orderBy(sql`${invoices.periodEnd} DESC`).limit(1);
    const [activePaid]=await ctx.db.select({id:invoices.id,periodStart:invoices.periodStart,periodEnd:invoices.periodEnd}).from(invoices).where(and(eq(invoices.requestId,r.id),eq(invoices.status,'paid'),sql`${invoices.periodStart}<=${haitiDate()} AND ${invoices.periodEnd}>${haitiDate()}`)).limit(1);
    const [owner]=await ctx.db.select({banned:users.banned}).from(users).where(eq(users.id,p.ownerId));
    // At most one invoice is open per request (issue refuses a second): the subscription's next step.
    const [openInvoice]=await ctx.db.select({id:invoices.id,status:invoices.status,periodStart:invoices.periodStart,periodEnd:invoices.periodEnd,grossMinor:invoices.grossMinor}).from(invoices).where(and(eq(invoices.requestId,r.id),sql`${invoices.status} IN ('issued','company_accepted','accepted')`)).limit(1);
    return {providerAvailable:p.status==='approved'&&!!owner&&!owner.banned,items:rows.slice(0,20),open:openInvoice??null,autoRenew:await autoRenewOf(ctx.db,r.id),nextCursor:rows.length>20?rows[19]!.id:null,activePaid:activePaid??null,latestPaid:latestPaid??null,isAdmin:ctx.user.role==='admin'&&ctx.user.id!==r.customerId&&ctx.user.id!==p.ownerId};
  }),
  /** Automatic monthly renewal: the household or the company turns its own consent on or off. */
  setAutoRenew:protectedProcedure.input(z.object({requestId:id,on:z.boolean(),consent:z.boolean().default(false)})).mutation(async({ctx,input})=>{
    const [r]=await ctx.db.select().from(requests).where(eq(requests.id,input.requestId));if(!r)fail('NOT_FOUND','not_found');
    const [p]=await ctx.db.select().from(providers).where(eq(providers.id,r.providerId));
    const side=ctx.user.id===r.customerId?'customer':ctx.user.id===p?.ownerId?'provider':null;if(!side)fail('NOT_FOUND','not_found');
    if(input.on&&!input.consent)fail('BAD_REQUEST','billing_consent');if(input.on&&r.status!=='awaiting_payment')fail('CONFLICT','wrong_status');
    await setAutoRenew(ctx.db,r.id,side,input.on);return autoRenewOf(ctx.db,r.id);
  }),
  /** Runs renewals now (the daily cron does the same). */
  runRenewals:adminProcedure.mutation(({ctx})=>runRenewals(ctx)),
  issue:adminProcedure.input(z.object({requestId:id,periodStart:z.string().refine(validDate,'billing_date'),paymentInstructions:z.string().trim().min(10).max(1000),clientId:z.string().min(8).max(64),note})).mutation(async({ctx,input})=>{
    const [prior]=await ctx.db.select({id:invoices.id,requestId:invoices.requestId,periodStart:invoices.periodStart,paymentInstructions:invoices.paymentInstructions}).from(invoices).where(and(eq(invoices.createdBy,ctx.user.id),eq(invoices.clientId,input.clientId)));
    if(prior){if(prior.requestId!==input.requestId||prior.periodStart!==input.periodStart||prior.paymentInstructions!==input.paymentInstructions)fail('CONFLICT','billing_changed');return {id:prior.id};}
    const [r]=await ctx.db.select().from(requests).where(eq(requests.id,input.requestId));if(!r)fail('NOT_FOUND','not_found');
    const [p]=await ctx.db.select().from(providers).where(eq(providers.id,r.providerId));if(!p)fail('NOT_FOUND','not_found');independent(ctx.user.id,r.customerId,p.ownerId);
    const today=haitiDate(),max=new Date(Date.parse(`${today}T12:00:00Z`)+180*86400000).toISOString().slice(0,10);
    if(input.periodStart<today||input.periodStart<r.startDate||input.periodStart>max)fail('BAD_REQUEST','billing_date');
    const end=billingPeriodEnd(input.periodStart),windows=invoiceWindows(input.periodStart,r.planSnapshot),fee=Math.floor(r.planSnapshot.priceMinor*COMPANY_FEE_BPS/10000),invoiceId=nanoid();
    if(windows[0]!.startsAt<=Date.now())fail('BAD_REQUEST','billing_deadline');
    await ctx.db.run(sql`INSERT INTO company_invoices (id,request_id,provider_id,customer_id,created_by,client_id,period_start,period_end,gross_minor,fee_bps,fee_minor,company_minor,windows,payment_instructions,history)
      SELECT ${invoiceId},${r.id},${r.providerId},${r.customerId},${ctx.user.id},${input.clientId},${input.periodStart},${end},${r.planSnapshot.priceMinor},${COMPANY_FEE_BPS},${fee},${r.planSnapshot.priceMinor-fee},${JSON.stringify(windows)},${input.paymentInstructions},${JSON.stringify([billingEvent(1,ctx.user.id,'issued',input.note)])}
      WHERE EXISTS(SELECT 1 FROM collection_requests WHERE id=${r.id} AND status='awaiting_payment') AND ${providerReady(r.providerId)}
      AND EXISTS(SELECT 1 FROM collection_providers WHERE id=${r.providerId} AND version=${r.providerSnapshot.version})
      AND EXISTS(SELECT 1 FROM collection_plans WHERE id=${r.planId} AND status='published' AND version=${r.planSnapshot.version})
      AND EXISTS(SELECT 1 FROM users WHERE id=${r.customerId} AND banned=0)
      AND NOT EXISTS(SELECT 1 FROM company_invoices WHERE request_id=${r.id} AND status!='void' AND period_start<${end} AND period_end>${input.periodStart})
      AND NOT EXISTS(SELECT 1 FROM company_invoices WHERE request_id=${r.id} AND status IN ('issued','company_accepted','accepted'))
      ON CONFLICT(created_by,client_id) DO NOTHING`);
    const [created]=await ctx.db.select().from(invoices).where(and(eq(invoices.createdBy,ctx.user.id),eq(invoices.clientId,input.clientId)));if(!created)fail('CONFLICT','billing_unavailable');if(created.requestId!==input.requestId||created.periodStart!==input.periodStart||created.paymentInstructions!==input.paymentInstructions)fail('CONFLICT','billing_changed');notifyInvoiceChanged(ctx,created.id,ctx.user.id);return {id:created.id};
  }),
  getInvoice:protectedProcedure.input(account.extend({id})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);const {i,r,p}=await loadInvoice(ctx.db,input.id);if(!canReadInvoice(ctx.user,i,p))fail('NOT_FOUND','not_found');
    const admin=ctx.user.role==='admin',customer=ctx.user.id===i.customerId,owner=ctx.user.id===p.ownerId;
    const records=admin&&!owner||customer?await ctx.db.select().from(payments).where(eq(payments.invoiceId,i.id)).orderBy(asc(payments.id)):[];
    const transfers=await Promise.all(records.map(async pay=>({...pay,proofs:await documentIds(ctx.db,'payment',pay.id)})));
    const pickups=await ctx.db.select().from(jobs).where(eq(jobs.invoiceId,i.id)).orderBy(asc(jobs.localDate));
    return {...i,history:owner?i.history.map(h=>({...h,note:''})):i.history,paymentInstructions:admin&&!owner||customer?i.paymentInstructions:null,plan:r.planSnapshot,providerName:r.providerSnapshot.name,
      payments:transfers,pickups,isCustomer:customer,isOwner:owner,isAdmin:admin,independentAdmin:admin&&!customer&&!owner,deadline:i.windows[0]!.startsAt,transfersEnabled:false as const,
      online:{available:!!ctx.payments&&customer&&!owner&&r.status==='awaiting_payment'&&invoiceOpenForOnline(i)&&!records.some(x=>x.status==='reported'||x.status==='verified'),pending:customer?!!(await openInvoiceAttempt(ctx.db,i.id)):false}};
  }),
  acceptInvoice:protectedProcedure.input(revision.extend({consent:z.literal(true)})).mutation(async({ctx,input})=>{
    const {i,p}=await loadInvoice(ctx.db,input.id);current(i.version,input.version);
    const isOwner=ctx.user.id===p.ownerId,isCustomer=ctx.user.id===i.customerId;
    if(i.status==='issued'?!isOwner:i.status==='company_accepted'?!isCustomer:true)fail('FORBIDDEN','billing_consent');
    if(i.windows[0]!.startsAt<=Date.now())fail('BAD_REQUEST','billing_deadline');
    const next=i.status==='issued'?'company_accepted':'accepted';
    const rows=await ctx.db.update(invoices).set({status:next,version:i.version+1,history:[...i.history,billingEvent(i.version+1,ctx.user.id,next)]})
      .where(and(eq(invoices.id,i.id),eq(invoices.version,input.version),eq(invoices.status,i.status),providerReady(i.providerId))).returning({id:invoices.id});if(!rows.length)fail('CONFLICT','billing_changed');notifyInvoiceChanged(ctx,i.id,ctx.user.id);return rows[0]!;
  }),
  voidInvoice:protectedProcedure.input(revision.extend({note})).mutation(async({ctx,input})=>{
    const {i,p}=await loadInvoice(ctx.db,input.id);if(!canReadInvoice(ctx.user,i,p))fail('NOT_FOUND','not_found');current(i.version,input.version);
    const rows=await ctx.db.update(invoices).set({status:'void',version:i.version+1,history:[...i.history,billingEvent(i.version+1,ctx.user.id,'void',input.note)]})
      .where(and(eq(invoices.id,i.id),eq(invoices.version,input.version),sql`${invoices.status} IN ('issued','company_accepted','accepted')`,sql`NOT EXISTS(SELECT 1 FROM company_payments WHERE invoice_id=${i.id} AND status IN ('reported','verified'))`)).returning({id:invoices.id});if(!rows.length)fail('CONFLICT','billing_cancel');return rows[0]!;
  }),
  reportPayment:protectedProcedure.input(z.object({invoiceId:id,clientId:z.string().min(8).max(64),...paymentFields,amountMinor:amount,note})).mutation(async({ctx,input})=>{
    const {i,p}=await loadInvoice(ctx.db,input.invoiceId);if(ctx.user.id!==i.customerId&&ctx.user.role!=='admin')fail('FORBIDDEN','forbidden');if(ctx.user.id===p.ownerId)fail('FORBIDDEN','billing_independent');
    if(input.amountMinor!==i.grossMinor)fail('BAD_REQUEST','billing_full_amount');
    const prior=(await ctx.db.select().from(payments).where(and(eq(payments.recordedBy,ctx.user.id),eq(payments.clientId,input.clientId))))[0];
    if(prior){if(prior.invoiceId!==i.id||prior.amountMinor!==input.amountMinor||prior.providerKey!==referenceKey(input.provider)||prior.referenceKey!==referenceKey(input.reference)||prior.method!==input.method||prior.receivedAt.getTime()!==input.paidAt)fail('CONFLICT','billing_changed');return {id:prior.id};}
    if(i.status!=='accepted'||i.windows[0]!.startsAt<=Date.now())fail('CONFLICT','billing_deadline');
    if(await openInvoiceAttempt(ctx.db,i.id))fail('CONFLICT','billing_online_pending');
    try {const rows=await ctx.db.insert(payments).values({id:nanoid(),invoiceId:i.id,recordedBy:ctx.user.id,clientId:input.clientId,amountMinor:input.amountMinor,method:input.method,provider:input.provider,providerKey:referenceKey(input.provider),reference:input.reference,referenceKey:referenceKey(input.reference),receivedAt:new Date(input.paidAt),history:[billingEvent(1,ctx.user.id,'reported',input.note)]}).returning({id:payments.id});notifyAdminsPaymentReported(ctx,rows[0]!.id,ctx.user.id);return rows[0]!;}catch(e){
      if(isUniqueConflict(e)){const [winner]=await ctx.db.select().from(payments).where(and(eq(payments.recordedBy,ctx.user.id),eq(payments.clientId,input.clientId)));if(winner){if(winner.invoiceId!==i.id||winner.amountMinor!==input.amountMinor||winner.method!==input.method||winner.providerKey!==referenceKey(input.provider)||winner.referenceKey!==referenceKey(input.reference)||winner.receivedAt.getTime()!==input.paidAt)fail('CONFLICT','billing_changed');return {id:winner.id};}}
      return uniqueError(e);}
  }),
  reviewPayment:adminProcedure.input(revision.extend({decision:z.enum(['verified','rejected']),confirmedReceipt:z.boolean().default(false),note})).mutation(async({ctx,input})=>{
    const {payment:pay,i,r,p}=await loadPayment(ctx.db,input.id);independent(ctx.user.id,i.customerId,p.ownerId);if(pay.recordedBy===ctx.user.id)fail('FORBIDDEN','billing_independent');
    if(pay.status===input.decision)return {id:i.id};current(pay.version,input.version);
    if(await ctx.db.get(sql`SELECT id FROM company_documents WHERE kind='payment' AND target_id=${pay.id} AND uploaded_by=${ctx.user.id}`))fail('FORBIDDEN','billing_independent');
    if(input.decision==='rejected') {
      const rows=await ctx.db.update(payments).set({status:'rejected',version:pay.version+1,verifiedBy:ctx.user.id,history:[...pay.history,billingEvent(pay.version+1,ctx.user.id,'rejected',input.note)]}).where(and(eq(payments.id,pay.id),eq(payments.version,input.version),eq(payments.status,'reported'))).returning({id:payments.id});if(!rows.length)fail('CONFLICT','billing_changed');notifyPaymentReviewed(ctx,pay.id,ctx.user.id);return {id:i.id};
    }
    if(!input.confirmedReceipt)fail('BAD_REQUEST','billing_verify_check');
    if(i.status!=='accepted'||i.windows[0]!.startsAt<=Date.now())fail('BAD_REQUEST','billing_deadline');
    try {await ctx.db.$client.batch([
      ctx.db.$client.prepare(`UPDATE company_payments SET status='verified',verified_by=?,version=version+1,history=? WHERE id=? AND version=? AND status='reported'
        AND EXISTS(SELECT 1 FROM company_documents WHERE kind='payment' AND target_id=?)
        AND EXISTS(SELECT 1 FROM company_invoices WHERE id=? AND status='accepted' AND gross_minor=company_payments.amount_minor)
        AND EXISTS(SELECT 1 FROM collection_requests WHERE id=? AND status='awaiting_payment')
        AND EXISTS(SELECT 1 FROM collection_providers p JOIN users u ON u.id=p.owner_id WHERE p.id=? AND p.status='approved' AND p.version=? AND u.banned=0)
        AND EXISTS(SELECT 1 FROM collection_plans WHERE id=? AND status='published' AND version=?)
        AND EXISTS(SELECT 1 FROM users WHERE id=? AND banned=0)`).bind(ctx.user.id,JSON.stringify([...pay.history,billingEvent(pay.version+1,ctx.user.id,'verified',input.note)]),pay.id,input.version,pay.id,i.id,r.id,p.id,r.providerSnapshot.version,r.planId,r.planSnapshot.version,i.customerId),
      ctx.db.$client.prepare(`UPDATE company_invoices SET status='paid',verified_payment_id=?,version=version+1,history=? WHERE id=? AND version=? AND status='accepted' AND EXISTS(SELECT 1 FROM company_payments WHERE id=? AND status='verified' AND verified_by=?)`).bind(pay.id,JSON.stringify([...i.history,billingEvent(i.version+1,ctx.user.id,'paid')]),i.id,i.version,pay.id,ctx.user.id),
      ctx.db.$client.prepare(`INSERT INTO company_pickups (id,invoice_id,local_date,starts_at,ends_at,gross_minor,company_minor,history)
        SELECT ?||'-'||json_extract(w.value,'$.date'),i.id,json_extract(w.value,'$.date'),json_extract(w.value,'$.startsAt'),json_extract(w.value,'$.endsAt'),json_extract(w.value,'$.grossMinor'),json_extract(w.value,'$.companyMinor'),?
        FROM company_invoices i,json_each(i.windows) w WHERE i.id=? AND i.status='paid' AND i.verified_payment_id=? ON CONFLICT(invoice_id,local_date) DO NOTHING`).bind(i.id,JSON.stringify([billingEvent(1,ctx.user.id,'scheduled')]),i.id,pay.id),
    ]);}catch(e){return uniqueError(e);}
    const [done]=await ctx.db.select().from(payments).where(eq(payments.id,pay.id));if(done?.status!=='verified')fail('CONFLICT','billing_unavailable');notifyPaymentReviewed(ctx,pay.id,ctx.user.id);return {id:i.id};
  }),
  reversePayment:adminProcedure.input(revision.extend({note})).mutation(async({ctx,input})=>{
    const {payment:pay,i,p}=await loadPayment(ctx.db,input.id);independent(ctx.user.id,i.customerId,p.ownerId);
    if(ctx.user.id===pay.verifiedBy||ctx.user.id===pay.recordedBy)fail('FORBIDDEN','billing_independent');current(pay.version,input.version);
    if(pay.status!=='verified'||i.status!=='paid')fail('BAD_REQUEST','wrong_status');
    await ctx.db.$client.batch([
      ctx.db.$client.prepare(`UPDATE company_invoices SET status='void',version=version+1,history=? WHERE id=? AND version=? AND status='paid' AND NOT EXISTS(SELECT 1 FROM company_pickups WHERE invoice_id=? AND status='confirmed')`).bind(JSON.stringify([...i.history,billingEvent(i.version+1,ctx.user.id,'correction',input.note)]),i.id,i.version,i.id),
      ctx.db.$client.prepare(`UPDATE company_payments SET status='reversed',version=version+1,history=? WHERE id=? AND version=? AND status='verified' AND EXISTS(SELECT 1 FROM company_invoices WHERE id=? AND status='void')`).bind(JSON.stringify([...pay.history,billingEvent(pay.version+1,ctx.user.id,'correction',input.note)]),pay.id,pay.version,i.id),
      ctx.db.$client.prepare(`UPDATE company_pickups SET status='cancelled',version=version+1,history=json_insert(history,'$[#]',json_set(json(?),'$.version',version+1)) WHERE invoice_id=? AND status!='confirmed' AND EXISTS(SELECT 1 FROM company_invoices WHERE id=? AND status='void')`).bind(JSON.stringify(billingEvent(0,ctx.user.id,'correction',input.note)),i.id,i.id),
    ]);
    const [done]=await ctx.db.select().from(payments).where(eq(payments.id,pay.id));if(done?.status!=='reversed')fail('CONFLICT','billing_correction');return {id:i.id};
  }),
  worklist:protectedProcedure.input(account.extend({providerId:id,date:z.string().refine(validDate,'billing_date'),cursor:id.optional()})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);const [p]=await ctx.db.select().from(providers).where(eq(providers.id,input.providerId));if(!p||ctx.user.id!==p.ownerId&&ctx.user.role!=='admin')fail('NOT_FOUND','not_found');
    const rows=await ctx.db.select({id:jobs.id,status:jobs.status,startsAt:jobs.startsAt,endsAt:jobs.endsAt,companyMinor:jobs.companyMinor,address:requests.addressSnapshot}).from(jobs).innerJoin(invoices,eq(invoices.id,jobs.invoiceId)).innerJoin(requests,eq(requests.id,invoices.requestId))
      .where(and(eq(invoices.providerId,p.id),eq(jobs.localDate,input.date),input.cursor?gt(jobs.id,input.cursor):undefined)).orderBy(asc(jobs.id)).limit(21);
    return {items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
  getPickup:protectedProcedure.input(account.extend({id})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);const {job,i,r,p}=await loadPickup(ctx.db,input.id);if(!canReadInvoice(ctx.user,i,p))fail('NOT_FOUND','not_found');
    return {...job,invoiceId:i.id,providerName:r.providerSnapshot.name,address:r.addressSnapshot,maxBags:r.planSnapshot.bagsPerPickup,isCustomer:ctx.user.id===i.customerId,isOwner:ctx.user.id===p.ownerId,independentAdmin:ctx.user.role==='admin'&&ctx.user.id!==i.customerId&&ctx.user.id!==p.ownerId,proofs:await documentIds(ctx.db,'pickup',job.id)};
  }),
  completePickup:protectedProcedure.input(revision.extend({lat:z.number(),lng:z.number(),bags:z.number().int().positive(),note})).mutation(async({ctx,input})=>{
    const {job,i,r,p}=await loadPickup(ctx.db,input.id);if(ctx.user.id!==p.ownerId)fail('FORBIDDEN','provider_owner');current(job.version,input.version);
    if(Date.now()<job.startsAt.getTime()||Date.now()>job.endsAt.getTime()+48*3600000)fail('BAD_REQUEST','billing_pickup_time');
    if(input.bags>r.planSnapshot.bagsPerPickup||distanceM(input,r.addressSnapshot)>250)fail('BAD_REQUEST','billing_pickup_location');
    const rows=await ctx.db.update(jobs).set({status:'completed',bags:input.bags,lat:input.lat,lng:input.lng,completedBy:ctx.user.id,version:job.version+1,history:[...job.history,billingEvent(job.version+1,ctx.user.id,'completed',input.note)]})
      .where(and(eq(jobs.id,job.id),eq(jobs.version,input.version),eq(jobs.status,'scheduled'),providerReady(p.id),sql`EXISTS(SELECT 1 FROM company_invoices WHERE id=${i.id} AND status='paid') AND EXISTS(SELECT 1 FROM company_documents WHERE kind='pickup' AND target_id=${job.id} AND created_at>=${Math.max(job.startsAt.getTime()-12*3600000,Date.now()-24*3600000)})`)).returning({id:jobs.id});if(!rows.length)fail('CONFLICT','billing_evidence');return rows[0]!;
  }),
  decidePickup:protectedProcedure.input(revision.extend({action:z.enum(['confirmed','disputed','missed']),note})).mutation(async({ctx,input})=>{
    const {job,i,p}=await loadPickup(ctx.db,input.id);current(job.version,input.version);
    const customer=ctx.user.id===i.customerId,owner=ctx.user.id===p.ownerId,admin=ctx.user.role==='admin'&&!customer&&!owner&&ctx.user.id!==job.completedBy;
    if(!customer&&!owner&&!admin)fail('FORBIDDEN','forbidden');
    let allowed=false;
    if(customer)allowed=job.status==='completed'&&input.action!=='missed';
    if(owner)allowed=job.status==='scheduled'&&input.action==='missed'&&Date.now()>=job.endsAt.getTime();
    if(admin)allowed=['completed','disputed'].includes(job.status)&&input.action!=='disputed';
    if(!allowed)fail('BAD_REQUEST','wrong_status');
    const rows=await ctx.db.update(jobs).set({status:input.action,confirmedBy:input.action==='confirmed'?ctx.user.id:null,version:job.version+1,history:[...job.history,billingEvent(job.version+1,ctx.user.id,input.action,input.note)]})
      .where(and(eq(jobs.id,job.id),eq(jobs.version,input.version),eq(jobs.status,job.status),sql`EXISTS(SELECT 1 FROM company_invoices WHERE id=${i.id} AND status='paid')`,input.action==='confirmed'?sql`EXISTS(SELECT 1 FROM company_documents WHERE kind='pickup' AND target_id=${job.id})`:sql`1=1`)).returning({id:jobs.id});if(!rows.length)fail('CONFLICT','billing_changed');return rows[0]!;
  }),
  companyAccount:protectedProcedure.input(account.extend({providerId:id,cursor:id.optional()})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);const [p]=await ctx.db.select().from(providers).where(eq(providers.id,input.providerId));if(!p||ctx.user.id!==p.ownerId&&ctx.user.role!=='admin')fail('NOT_FOUND','not_found');
    const rows=await ctx.db.select().from(payouts).where(and(eq(payouts.providerId,p.id),input.cursor?gt(payouts.id,input.cursor):undefined)).orderBy(asc(payouts.id)).limit(21);
    return {name:p.name,balance:await companyBalance(ctx.db,p.id),items:rows.slice(0,20),nextCursor:rows.length>20?rows[19]!.id:null,canRequest:p.status==='approved',feeBps:COMPANY_FEE_BPS};
  }),
  requestPayout:protectedProcedure.input(z.object({providerId:id,amountMinor:amount,clientId:z.string().min(8).max(64),note})).mutation(async({ctx,input})=>{
    const [p]=await ctx.db.select().from(providers).where(eq(providers.id,input.providerId));if(!p||ctx.user.id!==p.ownerId&&ctx.user.role!=='admin')fail('NOT_FOUND','not_found');
    const [prior]=await ctx.db.select().from(payouts).where(and(eq(payouts.createdBy,ctx.user.id),eq(payouts.clientId,input.clientId)));if(prior){if(prior.providerId!==p.id||prior.amountMinor!==input.amountMinor)fail('CONFLICT','billing_changed');return {id:prior.id};}
    await ctx.db.run(sql`INSERT INTO company_payouts (id,provider_id,recipient_id,created_by,client_id,amount_minor,history)
      SELECT ${nanoid()},${p.id},${p.ownerId},${ctx.user.id},${input.clientId},${input.amountMinor},${JSON.stringify([billingEvent(1,ctx.user.id,'requested',input.note)])}
      WHERE ${providerReady(p.id)} AND ${availableCompany(p.id)}>=${input.amountMinor} ON CONFLICT(created_by,client_id) DO NOTHING`);
    const [row]=await ctx.db.select().from(payouts).where(and(eq(payouts.createdBy,ctx.user.id),eq(payouts.clientId,input.clientId)));if(!row)fail('CONFLICT','billing_insufficient');if(row.providerId!==p.id||row.amountMinor!==input.amountMinor)fail('CONFLICT','billing_changed');notifyAdminsPayoutRequested(ctx,row.id,ctx.user.id);return {id:row.id};
  }),
  getPayout:protectedProcedure.input(account.extend({id})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);const p=await loadCompanyPayout(ctx.db,input.id);if(ctx.user.role!=='admin'&&ctx.user.id!==p.recipientId)fail('NOT_FOUND','not_found');
    const [company]=await ctx.db.select({name:providers.name}).from(providers).where(eq(providers.id,p.providerId));return {...p,companyName:company!.name,proofs:await documentIds(ctx.db,'payout',p.id),isRecipient:ctx.user.id===p.recipientId,isAdmin:ctx.user.role==='admin',canApprove:ctx.user.role==='admin'&&ctx.user.id!==p.recipientId&&ctx.user.id!==p.createdBy,transfersEnabled:false as const};
  }),
  reviewPayout:adminProcedure.input(revision.extend({action:z.enum(['approved','rejected','cancelled']),note})).mutation(async({ctx,input})=>{
    const p=await loadCompanyPayout(ctx.db,input.id);current(p.version,input.version);if(ctx.user.id===p.recipientId||input.action==='approved'&&ctx.user.id===p.createdBy)fail('FORBIDDEN','billing_independent');
    if(input.action==='cancelled')await assertNoTransfer(ctx.db,'company',p.id);const rows=await ctx.db.update(payouts).set({status:input.action,approvedBy:input.action==='approved'?ctx.user.id:p.approvedBy,version:p.version+1,history:[...p.history,billingEvent(p.version+1,ctx.user.id,input.action,input.note)]})
      .where(and(eq(payouts.id,p.id),eq(payouts.version,input.version),input.action==='cancelled'?sql`${payouts.status} IN ('requested','approved')`:eq(payouts.status,'requested'),input.action==='approved'?providerReady(p.providerId):sql`1=1`)).returning({id:payouts.id});if(!rows.length)fail('CONFLICT','billing_changed');notifyCompanyPayoutChanged(ctx,p.id,ctx.user.id);return rows[0]!;
  }),
  markSent:adminProcedure.input(revision.extend({...paymentFields,note})).mutation(async({ctx,input})=>{
    const p=await loadCompanyPayout(ctx.db,input.id);if(ctx.user.id===p.recipientId)fail('FORBIDDEN','billing_independent');
    if(['sent','confirmed','disputed'].includes(p.status)&&p.method===input.method&&p.providerKey===referenceKey(input.provider)&&p.referenceKey===referenceKey(input.reference)&&p.paidAt?.getTime()===input.paidAt)return {id:p.id};current(p.version,input.version);await assertNoTransfer(ctx.db,'company',p.id);
    try{const rows=await ctx.db.update(payouts).set({status:'sent',method:input.method,provider:input.provider,providerKey:referenceKey(input.provider),reference:input.reference,referenceKey:referenceKey(input.reference),paidAt:new Date(input.paidAt),version:p.version+1,history:[...p.history,billingEvent(p.version+1,ctx.user.id,'sent',input.note)]})
      .where(and(eq(payouts.id,p.id),eq(payouts.version,input.version),eq(payouts.status,'approved'),providerReady(p.providerId),sql`EXISTS(SELECT 1 FROM company_documents WHERE kind='payout' AND target_id=${p.id})`)).returning({id:payouts.id});if(!rows.length)fail('CONFLICT','billing_evidence');notifyCompanyPayoutChanged(ctx,p.id,ctx.user.id);return rows[0]!;}catch(e){return uniqueError(e);}
  }),
  payoutNote:adminProcedure.input(revision.extend({note})).mutation(async({ctx,input})=>{
    const p=await loadCompanyPayout(ctx.db,input.id);current(p.version,input.version);if(ctx.user.id===p.recipientId)fail('FORBIDDEN','billing_independent');if(p.history.length>=180)fail('TOO_MANY_REQUESTS','billing_history_limit');
    const rows=await ctx.db.update(payouts).set({version:p.version+1,history:[...p.history,billingEvent(p.version+1,ctx.user.id,'note',input.note)]}).where(and(eq(payouts.id,p.id),eq(payouts.version,input.version))).returning({id:payouts.id});if(!rows.length)fail('CONFLICT','billing_changed');return rows[0]!;
  }),
  withdrawPayout:protectedProcedure.input(revision.extend({note})).mutation(async({ctx,input})=>{
    const p=await loadCompanyPayout(ctx.db,input.id);if(ctx.user.id!==p.recipientId&&ctx.user.id!==p.createdBy)fail('NOT_FOUND','not_found');current(p.version,input.version);
    const rows=await ctx.db.update(payouts).set({status:'cancelled',version:p.version+1,history:[...p.history,billingEvent(p.version+1,ctx.user.id,'cancelled',input.note)]}).where(and(eq(payouts.id,p.id),eq(payouts.version,input.version),eq(payouts.status,'requested'))).returning({id:payouts.id});if(!rows.length)fail('CONFLICT','billing_changed');return rows[0]!;
  }),
  confirmPayout:protectedProcedure.input(revision.extend({decision:z.enum(['confirmed','disputed']),note})).mutation(async({ctx,input})=>{
    const p=await loadCompanyPayout(ctx.db,input.id);if(ctx.user.id!==p.recipientId)fail('FORBIDDEN','billing_recipient');current(p.version,input.version);
    if(p.history.length>=180)fail('TOO_MANY_REQUESTS','billing_history_limit');
    const rows=await ctx.db.update(payouts).set({status:input.decision,version:p.version+1,history:[...p.history,billingEvent(p.version+1,ctx.user.id,input.decision,input.note)]})
      .where(and(eq(payouts.id,p.id),eq(payouts.version,input.version),sql`${payouts.status} IN ('sent','confirmed','disputed') AND ${payouts.status}!=${input.decision}`)).returning({id:payouts.id});if(!rows.length)fail('CONFLICT','billing_changed');return rows[0]!;
  }),
  adminQueue:adminProcedure.input(account.extend({kind:z.enum(['payments','payouts','pickups']),cursor:id.optional()})).query(async({ctx,input})=>{
    scoped(ctx.user.id,input.accountId);
    if(input.kind==='payments') {const rows=await ctx.db.select({id:payments.id,invoiceId:payments.invoiceId,name:providers.name,amountMinor:payments.amountMinor,status:payments.status}).from(payments).innerJoin(invoices,eq(invoices.id,payments.invoiceId)).innerJoin(providers,eq(providers.id,invoices.providerId)).where(and(eq(payments.status,'reported'),input.cursor?gt(payments.id,input.cursor):undefined)).orderBy(asc(payments.id)).limit(21);return {items:rows.slice(0,20).map(p=>({...p,id:p.invoiceId,target:'invoice' as const})),nextCursor:rows.length>20?rows[19]!.id:null};}
    if(input.kind==='pickups') {const rows=await ctx.db.select({id:jobs.id,name:providers.name,amountMinor:jobs.companyMinor,status:jobs.status}).from(jobs).innerJoin(invoices,eq(invoices.id,jobs.invoiceId)).innerJoin(providers,eq(providers.id,invoices.providerId)).where(and(eq(jobs.status,'disputed'),input.cursor?gt(jobs.id,input.cursor):undefined)).orderBy(asc(jobs.id)).limit(21);return {items:rows.slice(0,20).map(p=>({...p,target:'pickup' as const})),nextCursor:rows.length>20?rows[19]!.id:null};}
    const rows=await ctx.db.select({id:payouts.id,name:providers.name,amountMinor:payouts.amountMinor,status:payouts.status}).from(payouts).innerJoin(providers,eq(providers.id,payouts.providerId)).where(and(sql`${payouts.status} IN ('requested','approved','disputed')`,input.cursor?gt(payouts.id,input.cursor):undefined)).orderBy(asc(payouts.id)).limit(21);return {items:rows.slice(0,20).map(p=>({...p,target:'payout' as const})),nextCursor:rows.length>20?rows[19]!.id:null};
  }),
});
