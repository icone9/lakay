import { companyInvoices, companyPayments, companyPickups, companyPayouts, collectionRequests, collectionProviders, companyDocuments, type Db } from '@lakay/db';
import { and, eq, sql } from 'drizzle-orm';
import type { SessionUser } from '../lib/context';
import { fail } from '../lib/trpc';
export function billingEvent(version:number,actorId:string,action:string,note='') { return {version,actorId,action,note,at:Date.now()}; }
export function current(actual:number,expected:number) { if(actual!==expected)fail('CONFLICT','billing_changed'); }
export async function loadInvoice(db:Db,id:string) {
  const [i]=await db.select().from(companyInvoices).where(eq(companyInvoices.id,id));if(!i)fail('NOT_FOUND','not_found');
  const [r]=await db.select().from(collectionRequests).where(eq(collectionRequests.id,i.requestId));
  const [p]=await db.select().from(collectionProviders).where(eq(collectionProviders.id,i.providerId));
  if(!r||!p)fail('NOT_FOUND','not_found');return {i,r,p};
}
export function canReadInvoice(user:SessionUser,i:{customerId:string},p:{ownerId:string}) { return user.role==='admin'||user.id===i.customerId||user.id===p.ownerId; }
export async function loadPayment(db:Db,id:string) { const [payment]=await db.select().from(companyPayments).where(eq(companyPayments.id,id));if(!payment)fail('NOT_FOUND','not_found');return {payment,...await loadInvoice(db,payment.invoiceId)}; }
export async function loadPickup(db:Db,id:string) { const [job]=await db.select().from(companyPickups).where(eq(companyPickups.id,id));if(!job)fail('NOT_FOUND','not_found');return {job,...await loadInvoice(db,job.invoiceId)}; }
export async function loadCompanyPayout(db:Db,id:string) { const [payout]=await db.select().from(companyPayouts).where(eq(companyPayouts.id,id));if(!payout)fail('NOT_FOUND','not_found');return payout; }
export const providerReady=(id:string)=>sql`EXISTS (SELECT 1 FROM collection_providers p JOIN users u ON u.id=p.owner_id WHERE p.id=${id} AND p.status='approved' AND u.banned=0)`;
export const availableCompany=(id:string)=>sql`(COALESCE((SELECT SUM(j.company_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=${id} AND i.status='paid' AND j.status='confirmed'),0)-COALESCE((SELECT SUM(amount_minor) FROM company_payouts WHERE provider_id=${id} AND status IN ('requested','approved','sent','confirmed','disputed')),0))`;
export async function companyBalance(db:Db,id:string) {
  return (await db.get<{receivedMinor:number;earnedGrossMinor:number;earnedCompanyMinor:number;feeEarnedMinor:number;heldForServiceMinor:number;reservedMinor:number;sentMinor:number;availableMinor:number}>(sql`SELECT
    COALESCE((SELECT SUM(p.amount_minor) FROM company_payments p JOIN company_invoices i ON i.id=p.invoice_id WHERE i.provider_id=${id} AND p.status='verified'),0) AS receivedMinor,
    COALESCE((SELECT SUM(j.gross_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=${id} AND i.status='paid' AND j.status='confirmed'),0) AS earnedGrossMinor,
    COALESCE((SELECT SUM(j.company_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=${id} AND i.status='paid' AND j.status='confirmed'),0) AS earnedCompanyMinor,
    COALESCE((SELECT SUM(j.gross_minor-j.company_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=${id} AND i.status='paid' AND j.status='confirmed'),0) AS feeEarnedMinor,
    COALESCE((SELECT SUM(j.gross_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=${id} AND i.status='paid' AND j.status!='confirmed'),0) AS heldForServiceMinor,
    COALESCE((SELECT SUM(amount_minor) FROM company_payouts WHERE provider_id=${id} AND status IN ('requested','approved')),0) AS reservedMinor,
    COALESCE((SELECT SUM(amount_minor) FROM company_payouts WHERE provider_id=${id} AND status IN ('sent','confirmed','disputed')),0) AS sentMinor,
    ${availableCompany(id)} AS availableMinor`))!;
}
export const documentActive=sql`((d.kind='payment' AND EXISTS(SELECT 1 FROM company_payments WHERE id=d.target_id AND status IN ('reported','verified')))
 OR (d.kind='payout' AND EXISTS(SELECT 1 FROM company_payouts WHERE id=d.target_id AND status NOT IN ('rejected','cancelled')))
 OR (d.kind='pickup' AND EXISTS(SELECT 1 FROM company_pickups WHERE id=d.target_id AND status!='cancelled')))`;
export async function documentIds(db:Db,kind:'payment'|'payout'|'pickup',targetId:string) { return db.select({id:companyDocuments.id}).from(companyDocuments).where(and(eq(companyDocuments.kind,kind),eq(companyDocuments.targetId,targetId))); }
