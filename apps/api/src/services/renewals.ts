import { autoRenewals, collectionPlans, collectionProviders, collectionRequests, companyInvoices, SYSTEM_USER_ID, users, type Db } from "@lakay/db";
import { COMPANY_FEE_BPS, billingPeriodEnd, invoiceWindows } from "@lakay/db/company-billing";
import { haitiDate } from "@lakay/db/recurrence";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import type { Config } from "../lib/config";
import type { NotifyContext } from "../lib/notifications";
import { notifyRenewalPaused, notifyRenewalReady } from "./notices";

/**
 * Automatic monthly renewal (docs/ICONE_PAY_PLAN.md, phase 5). With both the household and
 * the company opted in, the next period's invoice is issued and agreed for them 7 days
 * before the paid period ends; the household is told to pay it (MonCash). It is the same
 * invoice an admin would issue, under the same database rules, created by the locked
 * `system` account. Nothing is ever charged automatically.
 */
type Ctx = NotifyContext & { db: Db; config: Config };
export const RENEW_DAYS_BEFORE = 7;
export const RENEWAL_INSTRUCTIONS = "Peye ak MonCash nan aplikasyon Lakay la, anvan premye pasaj peryòd la.";
export type PauseReason = "plan_changed" | "provider_unavailable" | "customer_unavailable" | "no_pickups";

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const event = (version: number, action: string, note = "") => ({ version, actorId: SYSTEM_USER_ID, action, note, at: Date.now() });

/** Runs every subscription due for renewal. Idempotent: safe to run as often as wanted. */
export async function runRenewals(ctx: Ctx, today = haitiDate()) {
  const due = await ctx.db.select({ requestId: autoRenewals.requestId }).from(autoRenewals)
    .innerJoin(collectionRequests, eq(collectionRequests.id, autoRenewals.requestId))
    .where(and(isNotNull(autoRenewals.customerAt), isNotNull(autoRenewals.providerAt), eq(collectionRequests.status, "awaiting_payment")));
  let renewed = 0, paused = 0;
  for (const { requestId } of due) {
    const result = await renewOne(ctx, requestId, today).catch(() => null);
    if (result === "renewed") renewed++;
    else if (result && result !== "not_due") paused++;
  }
  return { renewed, paused };
}

async function renewOne(ctx: Ctx, requestId: string, today: string): Promise<"renewed" | "not_due" | PauseReason> {
  const [r] = await ctx.db.select().from(collectionRequests).where(eq(collectionRequests.id, requestId));
  if (!r || r.status !== "awaiting_payment") return "not_due";
  const live = await ctx.db.select({ status: companyInvoices.status, periodStart: companyInvoices.periodStart, periodEnd: companyInvoices.periodEnd })
    .from(companyInvoices).where(and(eq(companyInvoices.requestId, r.id), ne(companyInvoices.status, "void"))).orderBy(desc(companyInvoices.periodEnd));
  const latest = live[0];
  // Renews only a paid subscription, never the first period, and never over an open invoice.
  if (!latest || latest.status !== "paid" || live.some((i) => i.status !== "paid")) return "not_due";
  if (latest.periodEnd > addDays(today, RENEW_DAYS_BEFORE)) return "not_due";
  const periodStart = latest.periodEnd >= today ? latest.periodEnd : today;

  const [plan] = await ctx.db.select().from(collectionPlans).where(eq(collectionPlans.id, r.planId));
  const [p] = await ctx.db.select().from(collectionProviders).where(eq(collectionProviders.id, r.providerId));
  const [owner] = p ? await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, p.ownerId)) : [];
  const [customer] = await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, r.customerId));
  let reason: PauseReason | null = null;
  if (!p || p.status !== "approved" || owner?.banned || p.version !== r.providerSnapshot.version) reason = "provider_unavailable";
  else if (!plan || plan.status !== "published" || plan.version !== r.planSnapshot.version) reason = "plan_changed";
  else if (!customer || customer.banned) reason = "customer_unavailable";
  let windows: ReturnType<typeof invoiceWindows> = [];
  if (!reason) {
    try { windows = invoiceWindows(periodStart, r.planSnapshot); } catch { windows = []; }
    if (!windows.length || windows[0]!.startsAt <= Date.now()) reason = "no_pickups";
  }
  if (reason) return pause(ctx, r.id, reason, latest.periodEnd);

  const end = billingPeriodEnd(periodStart), price = r.planSnapshot.priceMinor, fee = Math.floor(price * COMPANY_FEE_BPS / 10000);
  const invoiceId = `renew-${r.id}-${periodStart}`.slice(0, 64), c = ctx.db.$client;
  try {
    await c.batch([
      // The same conditions as an admin's issue; the insert trigger checks them again.
      c.prepare(`INSERT INTO company_invoices (id,request_id,provider_id,customer_id,created_by,client_id,period_start,period_end,gross_minor,fee_bps,fee_minor,company_minor,windows,payment_instructions,history)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS(SELECT 1 FROM collection_requests WHERE id=? AND status='awaiting_payment')
        AND EXISTS(SELECT 1 FROM collection_providers p JOIN users u ON u.id=p.owner_id WHERE p.id=? AND p.status='approved' AND p.version=? AND u.banned=0)
        AND EXISTS(SELECT 1 FROM collection_plans WHERE id=? AND status='published' AND version=?)
        AND EXISTS(SELECT 1 FROM auto_renewals WHERE request_id=? AND customer_at IS NOT NULL AND provider_at IS NOT NULL)
        AND NOT EXISTS(SELECT 1 FROM company_invoices WHERE request_id=? AND status IN ('issued','company_accepted','accepted'))
        AND NOT EXISTS(SELECT 1 FROM company_invoices WHERE request_id=? AND status!='void' AND period_start<? AND period_end>?)
        ON CONFLICT DO NOTHING`).bind(
        invoiceId, r.id, r.providerId, r.customerId, SYSTEM_USER_ID, `renew:${periodStart}:${r.id}`.slice(0, 64), periodStart, end, price, COMPANY_FEE_BPS, fee, price - fee,
        JSON.stringify(windows), RENEWAL_INSTRUCTIONS, JSON.stringify([event(1, "issued", "auto_renewal")]),
        r.id, r.providerId, r.providerSnapshot.version, r.planId, r.planSnapshot.version, r.id, r.id, r.id, end, periodStart),
      // Both sides agreed in advance when they turned renewal on.
      c.prepare(`UPDATE company_invoices SET status='company_accepted', version=2, history=json_insert(history,'$[#]',json(?)) WHERE id=? AND status='issued' AND version=1 AND created_by=?`)
        .bind(JSON.stringify(event(2, "company_accepted", "auto_renewal")), invoiceId, SYSTEM_USER_ID),
      c.prepare(`UPDATE company_invoices SET status='accepted', version=3, history=json_insert(history,'$[#]',json(?)) WHERE id=? AND status='company_accepted' AND version=2 AND created_by=?`)
        .bind(JSON.stringify(event(3, "accepted", "auto_renewal")), invoiceId, SYSTEM_USER_ID),
      c.prepare(`UPDATE auto_renewals SET paused_reason='', updated_at=? WHERE request_id=? AND EXISTS(SELECT 1 FROM company_invoices WHERE id=?)`).bind(Date.now(), r.id, invoiceId),
    ]);
  } catch {
    return pause(ctx, r.id, "no_pickups", latest.periodEnd);
  }
  const [made] = await ctx.db.select({ status: companyInvoices.status }).from(companyInvoices).where(eq(companyInvoices.id, invoiceId));
  if (made?.status !== "accepted") return "not_due";
  notifyRenewalReady(ctx, invoiceId);
  return "renewed";
}

async function pause(ctx: Ctx, requestId: string, reason: PauseReason, periodEnd: string) {
  const [row] = await ctx.db.select({ reason: autoRenewals.pausedReason }).from(autoRenewals).where(eq(autoRenewals.requestId, requestId));
  if (row?.reason !== reason) {
    await ctx.db.update(autoRenewals).set({ pausedReason: reason }).where(eq(autoRenewals.requestId, requestId));
    notifyRenewalPaused(ctx, requestId, reason, periodEnd);
  }
  return reason;
}

/** The household or the company turns renewal on (with consent) or off for themselves. */
export async function setAutoRenew(db: Db, requestId: string, side: "customer" | "provider", on: boolean) {
  const at = on ? new Date() : null;
  await db.insert(autoRenewals).values({ requestId, customerAt: side === "customer" ? at : null, providerAt: side === "provider" ? at : null })
    .onConflictDoUpdate({ target: autoRenewals.requestId, set: side === "customer" ? { customerAt: at, pausedReason: "" } : { providerAt: at, pausedReason: "" } });
}

export async function autoRenewOf(db: Db, requestId: string) {
  const [row] = await db.select().from(autoRenewals).where(eq(autoRenewals.requestId, requestId));
  return { customer: Boolean(row?.customerAt), provider: Boolean(row?.providerAt), pausedReason: (row?.pausedReason ?? "") as PauseReason | "" };
}

