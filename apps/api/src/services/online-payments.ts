import { cleanupCampaigns, collectionRequests, companyInvoices, companyPayments, collectionProviders, paymentAttempts, type Db } from "@lakay/db";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { TRPCError } from "@trpc/server";
import type { Config } from "../lib/config";
import type { NotifyContext } from "../lib/notifications";
import { attemptIdOf, PROVIDER_NAME, type Payments } from "../lib/payments";
import { reconcilePayouts } from "./payouts";
import { fail } from "../lib/trpc";
import { referenceKey } from "./funds";
import { notifyAdminsPaymentUnapplied, notifyContributionReceived, notifyPaymentReviewed, notifyPaymentUnapplied } from "./notices";

/**
 * Money in through Icone Pay (docs/ICONE_PAY_PLAN.md).
 *
 * The attempt row is written BEFORE the customer leaves the app and fixes purpose,
 * target, payer and amount; the webhook only says "order X for attempt Y succeeded".
 * Settlement is one D1 batch: a payment the invoice can still take is recorded and
 * verified (the database triggers check it against the attempt), the invoice becomes
 * paid and its pickups are created. Money the target can no longer take is kept as an
 * `unapplied` attempt for an admin to refund. Money that arrived is never dropped.
 */

/** A started checkout is reused for this long instead of opening a second one. */
export const REUSE_MS = 10 * 60_000;
/** While a checkout this recent is open, manual reports for the invoice are refused. */
export const PENDING_MS = 30 * 60_000;
/** No checkout this close to the first pickup: a slow payment would land too late. */
export const DEADLINE_MARGIN_MS = 30 * 60_000;

/** The attempt target for a contribution to Lakay operations (no campaign). */
export const OPERATIONS = "lakay";
/** Online donations: 50 HTG to 1 000 000 HTG, in centimes. */
export const MIN_CONTRIBUTION = 5_000, MAX_CONTRIBUTION = 100_000_000;
const SYSTEM = "system";

type Ctx = NotifyContext & { db: Db; config: Config; payments?: Payments };

/** Whether this invoice may start an online payment now (also shown to the app). */
export function invoiceOpenForOnline(i: { status: string; windows: { startsAt: number }[] }, now = Date.now()) {
  return i.status === "accepted" && i.windows[0]!.startsAt - now > DEADLINE_MARGIN_MS;
}

export async function openInvoiceAttempt(db: Db, invoiceId: string, sinceMs = PENDING_MS) {
  const [row] = await db.select().from(paymentAttempts).where(and(
    eq(paymentAttempts.purpose, "invoice"), eq(paymentAttempts.targetId, invoiceId), eq(paymentAttempts.status, "started"),
    gt(paymentAttempts.createdAt, new Date(Date.now() - sinceMs)),
  )).orderBy(desc(paymentAttempts.createdAt)).limit(1);
  return row ?? null;
}

export async function startInvoicePayment(ctx: Ctx, userId: string, invoiceId: string) {
  const payments = ctx.payments;
  if (!payments) fail("BAD_REQUEST", "payments_unavailable");
  const [i] = await ctx.db.select().from(companyInvoices).where(eq(companyInvoices.id, invoiceId));
  if (!i) fail("NOT_FOUND", "not_found");
  const [r] = await ctx.db.select().from(collectionRequests).where(eq(collectionRequests.id, i.requestId));
  const [p] = await ctx.db.select().from(collectionProviders).where(eq(collectionProviders.id, i.providerId));
  if (!r || !p || userId !== i.customerId) fail("NOT_FOUND", "not_found");
  if (userId === p.ownerId) fail("FORBIDDEN", "billing_independent");
  if (!invoiceOpenForOnline(i) || r.status !== "awaiting_payment") fail("CONFLICT", "billing_deadline");
  const [taken] = await ctx.db.select({ id: companyPayments.id }).from(companyPayments)
    .where(and(eq(companyPayments.invoiceId, i.id), inArray(companyPayments.status, ["reported", "verified"]))).limit(1);
  if (taken) fail("CONFLICT", "billing_payment_exists");

  const open = await openInvoiceAttempt(ctx.db, i.id, REUSE_MS);
  if (open?.checkoutUrl && open.payerId === userId && open.amountMinor === i.grossMinor) return { attemptId: open.id, url: open.checkoutUrl };

  const attemptId = nanoid();
  await ctx.db.insert(paymentAttempts).values({ id: attemptId, purpose: "invoice", targetId: i.id, payerId: userId, amountMinor: i.grossMinor, targetVersion: i.version });
  const back = (result: string) => `${ctx.config.APP_URL}/pay/return/${attemptId}?result=${result}`;
  let url: string;
  try {
    url = await payments.checkout({
      attemptId, amountMinor: i.grossMinor,
      label: `Lakay: ${r.planSnapshot.name} (${i.periodStart} – ${i.periodEnd})`.slice(0, 120),
      successUrl: back("success"), cancelUrl: back("cancel"),
    });
  } catch {
    await ctx.db.update(paymentAttempts).set({ status: "failed", note: "checkout_refused" }).where(eq(paymentAttempts.id, attemptId));
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "payments_unavailable" });
  }
  await ctx.db.update(paymentAttempts).set({ checkoutUrl: url }).where(eq(paymentAttempts.id, attemptId));
  return { attemptId, url };
}

/** A donation to an approved campaign's fund, or to Lakay operations (campaignId null). */
export async function startContribution(ctx: Ctx, userId: string, input: { campaignId: string | null; amountMinor: number; donorName: string }) {
  const payments = ctx.payments;
  if (!payments) fail("BAD_REQUEST", "payments_unavailable");
  if (!Number.isInteger(input.amountMinor) || input.amountMinor < MIN_CONTRIBUTION || input.amountMinor > MAX_CONTRIBUTION) fail("BAD_REQUEST", "fund_online_amount");
  let label = "Lakay: kontribisyon pou operasyon yo";
  if (input.campaignId) {
    const [c] = await ctx.db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, input.campaignId));
    if (!c || c.status !== "approved") fail("CONFLICT", "fund_campaign_required");
    label = `Lakay: ${c.title}`.slice(0, 120);
  }
  const attemptId = nanoid();
  await ctx.db.insert(paymentAttempts).values({
    id: attemptId, purpose: "contribution", targetId: input.campaignId ?? OPERATIONS, payerId: userId,
    amountMinor: input.amountMinor, targetVersion: 1, donorName: input.donorName.trim().slice(0, 80),
  });
  const back = (result: string) => `${ctx.config.APP_URL}/pay/return/${attemptId}?result=${result}`;
  let url: string;
  try { url = await payments.checkout({ attemptId, amountMinor: input.amountMinor, label, successUrl: back("success"), cancelUrl: back("cancel") }); }
  catch {
    await ctx.db.update(paymentAttempts).set({ status: "failed", note: "checkout_refused" }).where(eq(paymentAttempts.id, attemptId));
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "payments_unavailable" });
  }
  await ctx.db.update(paymentAttempts).set({ checkoutUrl: url }).where(eq(paymentAttempts.id, attemptId));
  return { attemptId, url };
}

export type SettleResult = "paid" | "unapplied" | "failed" | "refunded" | "started" | "ignored";

/**
 * Applies a gateway-confirmed payment to its attempt. Idempotent: a repeated webhook
 * for the same order returns the stored outcome. Callers have already verified the
 * order with the gateway; `amountMinor`/`currency` are what it says was paid.
 */
export async function settleAttempt(ctx: Ctx, attemptId: string, orderId: string, amountMinor: number, currency: string): Promise<SettleResult> {
  const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
  if (!a) return "ignored";
  if (a.status !== "started" && a.status !== "failed") {
    if (a.orderId === orderId) return a.status;
    // A second, different order for one attempt (paid twice). Keep it for a refund.
    return keepUnapplied(ctx, a, orderId, "duplicate_order");
  }
  if (currency.toLowerCase() !== "htg" || amountMinor !== a.amountMinor) return keepUnapplied(ctx, a, orderId, "amount_mismatch");
  if (a.purpose === "invoice") return settleInvoice(ctx, a, orderId);
  if (a.purpose === "contribution") return settleContribution(ctx, a, orderId);
  return keepUnapplied(ctx, a, orderId, "purpose_unavailable");
}

async function settleInvoice(ctx: Ctx, a: typeof paymentAttempts.$inferSelect, orderId: string): Promise<SettleResult> {
  const [i] = await ctx.db.select().from(companyInvoices).where(eq(companyInvoices.id, a.targetId));
  const [r] = i ? await ctx.db.select().from(collectionRequests).where(eq(collectionRequests.id, i.requestId)) : [];
  const now = Date.now(), payId = nanoid();
  const event = (action: string) => `json_object('version',version+1,'actorId','${SYSTEM}','action','${action}','note','','at',${now})`;
  if (i && r) {
    const c = ctx.db.$client;
    try {
      await c.batch([
        c.prepare(`UPDATE payment_attempts SET order_id=?, updated_at=? WHERE id=? AND status IN ('started','failed') AND (order_id IS NULL OR order_id=?)`).bind(orderId, now, a.id, orderId),
        // Only when the invoice can still take it; otherwise nothing is inserted and the
        // attempt below becomes 'unapplied'. The insert trigger re-checks it against the attempt.
        c.prepare(`INSERT INTO company_payments (id,invoice_id,recorded_by,client_id,amount_minor,method,provider,provider_key,reference,reference_key,received_at,history)
          SELECT ?,?,?,?,?,'online',?,?,?,?,?,json_array(json_object('version',1,'actorId','${SYSTEM}','action','reported','note','','at',?))
          WHERE EXISTS(SELECT 1 FROM company_invoices WHERE id=? AND status='accepted' AND gross_minor=? AND json_extract(windows,'$[0].startsAt')>?)
          AND EXISTS(SELECT 1 FROM collection_requests WHERE id=? AND status='awaiting_payment')
          AND EXISTS(SELECT 1 FROM collection_providers p JOIN users u ON u.id=p.owner_id WHERE p.id=? AND p.status='approved' AND p.version=? AND u.banned=0)
          AND EXISTS(SELECT 1 FROM collection_plans WHERE id=? AND status='published' AND version=?)
          AND EXISTS(SELECT 1 FROM users WHERE id=? AND banned=0)
          AND NOT EXISTS(SELECT 1 FROM company_payments WHERE invoice_id=? AND status='verified')`)
          .bind(payId, i.id, a.payerId, a.id, a.amountMinor, PROVIDER_NAME, referenceKey(PROVIDER_NAME), orderId, referenceKey(orderId), now, now,
            i.id, a.amountMinor, now, r.id, i.providerId, r.providerSnapshot.version, r.planId, r.planSnapshot.version, i.customerId, i.id),
        c.prepare(`UPDATE company_payments SET status='verified', version=version+1, history=json_insert(history,'$[#]',${event("verified")}) WHERE id=? AND status='reported'`).bind(payId),
        c.prepare(`UPDATE company_invoices SET status='paid', verified_payment_id=?, version=version+1, history=json_insert(history,'$[#]',${event("paid")}) WHERE id=? AND status='accepted' AND EXISTS(SELECT 1 FROM company_payments WHERE id=? AND status='verified')`).bind(payId, i.id, payId),
        c.prepare(`INSERT INTO company_pickups (id,invoice_id,local_date,starts_at,ends_at,gross_minor,company_minor,history)
          SELECT ?||'-'||json_extract(w.value,'$.date'),i.id,json_extract(w.value,'$.date'),json_extract(w.value,'$.startsAt'),json_extract(w.value,'$.endsAt'),json_extract(w.value,'$.grossMinor'),json_extract(w.value,'$.companyMinor'),json_array(json_object('version',1,'actorId','${SYSTEM}','action','scheduled','note','','at',?))
          FROM company_invoices i,json_each(i.windows) w WHERE i.id=? AND i.status='paid' AND i.verified_payment_id=? ON CONFLICT(invoice_id,local_date) DO NOTHING`).bind(i.id, now, i.id, payId),
        c.prepare(`UPDATE payment_attempts SET
            status=CASE WHEN EXISTS(SELECT 1 FROM company_payments WHERE id=? AND status='verified') THEN 'paid' ELSE 'unapplied' END,
            result_id=CASE WHEN EXISTS(SELECT 1 FROM company_payments WHERE id=? AND status='verified') THEN ? ELSE NULL END,
            note=CASE WHEN EXISTS(SELECT 1 FROM company_payments WHERE id=? AND status='verified') THEN '' ELSE 'not_payable' END,
            updated_at=? WHERE id=? AND status IN ('started','failed') AND order_id=?`).bind(payId, payId, payId, payId, now, a.id, orderId),
      ]);
    } catch (e) {
      // Lost a race with a concurrent delivery of the same webhook (the batch rolled back).
      const [after] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, a.id));
      if (after && after.status !== "started" && after.status !== "failed") return after.orderId === orderId ? after.status : keepUnapplied(ctx, after, orderId, "duplicate_order");
      throw e;
    }
  } else {
    return keepUnapplied(ctx, a, orderId, "not_payable");
  }
  const [done] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, a.id));
  if (done?.status === "paid") notifyPaymentReviewed(ctx, payId, SYSTEM);
  else if (done?.status === "unapplied") { notifyAdminsPaymentUnapplied(ctx, a.id); notifyPaymentUnapplied(ctx, a.id); }
  return done?.status ?? "ignored";
}

async function settleContribution(ctx: Ctx, a: typeof paymentAttempts.$inferSelect, orderId: string): Promise<SettleResult> {
  const campaignId = a.targetId === OPERATIONS ? null : a.targetId;
  const now = Date.now(), entryId = nanoid(), c = ctx.db.$client;
  const history = JSON.stringify([{ version: 1, actorId: SYSTEM, action: "recorded", note: "", at: now }]);
  try {
    await c.batch([
      c.prepare(`UPDATE payment_attempts SET order_id=?, updated_at=? WHERE id=? AND status IN ('started','failed') AND (order_id IS NULL OR order_id=?)`).bind(orderId, now, a.id, orderId),
      // Only while the campaign still takes money; otherwise the attempt becomes 'unapplied'.
      c.prepare(`INSERT INTO fund_contributions (id,campaign_id,recorded_by,client_id,amount_minor,donor_name,method,provider,provider_key,reference,reference_key,received_at,history)
        SELECT ?,?,?,?,?,?,'online',?,?,?,?,?,? WHERE (? IS NULL OR EXISTS(SELECT 1 FROM cleanup_campaigns WHERE id=? AND status='approved'))`)
        .bind(entryId, campaignId, a.payerId, a.id, a.amountMinor, a.donorName, PROVIDER_NAME, referenceKey(PROVIDER_NAME), orderId, referenceKey(orderId), now, history, campaignId, campaignId),
      c.prepare(`UPDATE payment_attempts SET
          status=CASE WHEN EXISTS(SELECT 1 FROM fund_contributions WHERE id=?) THEN 'paid' ELSE 'unapplied' END,
          result_id=CASE WHEN EXISTS(SELECT 1 FROM fund_contributions WHERE id=?) THEN ? ELSE NULL END,
          note=CASE WHEN EXISTS(SELECT 1 FROM fund_contributions WHERE id=?) THEN '' ELSE 'not_payable' END,
          updated_at=? WHERE id=? AND status IN ('started','failed') AND order_id=?`).bind(entryId, entryId, entryId, entryId, now, a.id, orderId),
    ]);
  } catch (e) {
    const [after] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, a.id));
    if (after && after.status !== "started" && after.status !== "failed") return after.orderId === orderId ? after.status : keepUnapplied(ctx, after, orderId, "duplicate_order");
    throw e;
  }
  const [done] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, a.id));
  if (done?.status === "paid") notifyContributionReceived(ctx, entryId);
  else if (done?.status === "unapplied") { notifyAdminsPaymentUnapplied(ctx, a.id); notifyPaymentUnapplied(ctx, a.id); }
  return done?.status ?? "ignored";
}

/** Money arrived for something that can't take it: keep it, tell admins and the payer. */
async function keepUnapplied(ctx: Ctx, a: typeof paymentAttempts.$inferSelect, orderId: string, note: string): Promise<SettleResult> {
  let id = a.id;
  if (a.status === "started" || a.status === "failed") {
    const rows = await ctx.db.update(paymentAttempts).set({ status: "unapplied", orderId, note })
      .where(and(eq(paymentAttempts.id, a.id), inArray(paymentAttempts.status, ["started", "failed"]))).returning({ id: paymentAttempts.id });
    if (!rows.length) return settleAttemptAgain(ctx, a.id, orderId);
  } else {
    const [known] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId));
    if (known) return known.status;
    id = nanoid();
    await ctx.db.insert(paymentAttempts).values({ id, purpose: a.purpose, targetId: a.targetId, payerId: a.payerId, amountMinor: a.amountMinor, targetVersion: a.targetVersion, orderId, status: "unapplied", note }).onConflictDoNothing();
  }
  notifyAdminsPaymentUnapplied(ctx, id);
  notifyPaymentUnapplied(ctx, id);
  return "unapplied";
}

async function settleAttemptAgain(ctx: Ctx, attemptId: string, orderId: string): Promise<SettleResult> {
  const [after] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
  return after?.orderId === orderId ? after.status : "ignored";
}

export async function failAttempt(db: Db, attemptId: string, orderId: string) {
  await db.update(paymentAttempts).set({ status: "failed", note: "gateway_failed" })
    .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.status, "started"), sql`(${paymentAttempts.orderId} IS NULL OR ${paymentAttempts.orderId}=${orderId})`));
}

/**
 * The webhook. Returns the HTTP status to answer: 200 once handled (or not ours),
 * 400 for a bad signature, 503 to make Icone Pay retry later.
 */
export async function handleWebhook(ctx: Ctx, rawBody: string, signature: string | null): Promise<number> {
  const payments = ctx.payments;
  if (!payments || payments.kind !== "icone") return 404;
  let event;
  try { event = payments.verify(rawBody, signature); } catch { return 400; }
  // Payout events: the payload's shape isn't documented, so ask Icone Pay about every
  // transfer still in flight instead of trusting it.
  if (event.event === "payout.paid" || event.event === "payout.failed") { await reconcilePayouts(ctx); return 200; }
  const attemptId = attemptIdOf(event.referenceId ?? "");
  if (!attemptId) return 200;
  if (event.event === "payment.failed") { await failAttempt(ctx.db, attemptId, event.orderId); return 200; }
  if (event.event !== "payment.success" || event.status !== "successful") return 200;
  // Ask again: the signature proves the sender, this also survives a leaked secret.
  const tx = await payments.transaction(event.orderId).catch(() => null);
  if (!tx || tx.status !== "success") return 503;
  if (tx.referenceId !== event.referenceId) return 400;
  if (tx.amountMinor !== event.amountMinor || tx.currency.toLowerCase() !== event.currency.toLowerCase()) {
    const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
    if (a) await keepUnapplied(ctx, a, event.orderId, "amount_mismatch");
    return 200;
  }
  await settleAttempt(ctx, attemptId, event.orderId, tx.amountMinor, tx.currency);
  return 200;
}
