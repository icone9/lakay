import { companyPayouts, gatewayPayouts, manualPayouts, payoutDestinations, users, type Db } from "@lakay/db";
import { and, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { Config } from "../lib/config";
import type { NotifyContext } from "../lib/notifications";
import { PROVIDER_NAME, type GatewayPayout, type Payments } from "../lib/payments";
import { sendSms } from "../lib/sms";
import { fail } from "../lib/trpc";
import { referenceKey } from "./funds";
import { notifyAdminsPayoutFailed, notifyCompanyPayoutChanged, notifyFundPayoutSent } from "./notices";

/**
 * Money out through Icone Pay (docs/ICONE_PAY_PLAN.md, phase 4): MonCash transfers for an
 * approved company payout or a reserved campaign (fund) payout. A payout is marked sent
 * only once Icone Pay says the transfer is paid; its MonCash transaction id is the proof.
 * The database triggers (migration 0018) refuse an 'online' send without that transfer.
 */
type Ctx = NotifyContext & { db: Db; config: Config; payments?: Payments };
type Kind = "company" | "fund";
const SYSTEM = "system";
const CODE_TTL_MS = 10 * 60_000, RESEND_MS = 60_000, MAX_ATTEMPTS = 5;

/** Haitian MonCash number as 509 + 8 digits, from what people type. Null if it isn't one. */
export function normalizeMsisdn(value: string): string | null {
  const digits = value.replace(/[\s().+-]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const local = digits.length === 8 ? digits : digits.length === 11 && digits.startsWith("509") ? digits.slice(3) : null;
  return local && /^[2-5]\d{7}$/.test(local) ? `509${local}` : null;
}

async function hashCode(config: Config, userId: string, code: string) {
  const data = new TextEncoder().encode(`${config.AUTH_SECRET}:payout:${userId}:${code}`);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function destinationOf(db: Db, userId: string) {
  const [d] = await db.select().from(payoutDestinations).where(eq(payoutDestinations.userId, userId));
  return d ?? null;
}

/**
 * Sets the caller's MonCash number. The phone they signed in with is already proven and
 * is confirmed at once; any other number gets an SMS code first.
 */
export async function setDestination(ctx: Ctx, userId: string, input: string) {
  const msisdn = normalizeMsisdn(input);
  if (!msisdn) fail("BAD_REQUEST", "payout_number_invalid");
  const [u] = await ctx.db.select({ phone: users.phoneNumber, verified: users.phoneNumberVerified }).from(users).where(eq(users.id, userId));
  const proven = Boolean(u?.verified && u.phone && normalizeMsisdn(u.phone) === msisdn);
  const current = await destinationOf(ctx.db, userId);
  if (current?.msisdn === msisdn && current.confirmedAt) return { msisdn, confirmed: true };
  if (!proven && current?.codeExpiresAt && current.msisdn === msisdn && current.updatedAt.getTime() > Date.now() - RESEND_MS) fail("TOO_MANY_REQUESTS", "payout_code_wait");

  const code = proven ? null : String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
  const values = {
    msisdn, confirmedAt: proven ? new Date() : null, attempts: 0,
    codeHash: code ? await hashCode(ctx.config, userId, code) : null,
    codeExpiresAt: code ? new Date(Date.now() + CODE_TTL_MS) : null,
  };
  await ctx.db.insert(payoutDestinations).values({ userId, ...values })
    .onConflictDoUpdate({ target: payoutDestinations.userId, set: { ...values, updatedAt: new Date() } });
  if (code) await sendSms(ctx.config, `+${msisdn}`, `Lakay: kòd pou konfime nimewo MonCash ou a se ${code}. Li bon pou 10 minit.`);
  return { msisdn, confirmed: proven };
}

export async function confirmDestination(ctx: Ctx, userId: string, code: string) {
  const d = await destinationOf(ctx.db, userId);
  if (!d || d.confirmedAt) return { confirmed: Boolean(d?.confirmedAt) };
  if (!d.codeHash || !d.codeExpiresAt || d.codeExpiresAt.getTime() < Date.now() || d.attempts >= MAX_ATTEMPTS) fail("BAD_REQUEST", "payout_code_expired");
  const ok = (await hashCode(ctx.config, userId, code.trim())) === d.codeHash;
  await ctx.db.update(payoutDestinations).set(ok
    ? { confirmedAt: new Date(), codeHash: null, codeExpiresAt: null, attempts: 0 }
    : { attempts: d.attempts + 1 }).where(eq(payoutDestinations.userId, userId));
  if (!ok) fail("BAD_REQUEST", "payout_code_wrong");
  return { confirmed: true };
}

/** The payout this transfer is for, with who may send it. */
async function target(db: Db, kind: Kind, payoutId: string) {
  if (kind === "company") {
    const [p] = await db.select().from(companyPayouts).where(eq(companyPayouts.id, payoutId));
    if (!p) fail("NOT_FOUND", "not_found");
    return { recipientId: p.recipientId, amountMinor: p.amountMinor, ready: p.status === "approved", sent: ["sent", "confirmed", "disputed"].includes(p.status) };
  }
  const [p] = await db.select().from(manualPayouts).where(eq(manualPayouts.id, payoutId));
  if (!p) fail("NOT_FOUND", "not_found");
  return { recipientId: p.recipientId, amountMinor: p.amountMinor, ready: p.status === "draft", sent: ["sent", "confirmed", "disputed"].includes(p.status) };
}

export async function transferFor(db: Db, kind: Kind, payoutId: string) {
  const rows = await db.select().from(gatewayPayouts).where(and(eq(gatewayPayouts.kind, kind), eq(gatewayPayouts.payoutId, payoutId)));
  // At most one isn't failed (unique index); it wins. Else the latest failure.
  return rows.find((r) => r.status !== "failed") ?? rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

/** Refuses manual send/cancel while a MonCash transfer is in flight or done (the DB does too). */
export async function assertNoTransfer(db: Db, kind: Kind, payoutId: string) {
  const g = await transferFor(db, kind, payoutId);
  if (g && g.status !== "failed") fail("CONFLICT", "payout_in_progress");
}

/** "Voye ak MonCash": an admin who isn't the recipient sends an approved payout. */
export async function sendPayout(ctx: Ctx, adminId: string, kind: Kind, payoutId: string) {
  const payments = ctx.payments;
  if (!payments) fail("BAD_REQUEST", "payments_unavailable");
  const t = await target(ctx.db, kind, payoutId);
  if (t.recipientId === adminId) fail("FORBIDDEN", kind === "fund" ? "fund_self_payout" : "billing_independent");
  const open = await transferFor(ctx.db, kind, payoutId);
  if (open && open.status !== "failed") return open; // already sending or sent: never twice
  if (!t.ready) fail("CONFLICT", "wrong_status");
  const d = await destinationOf(ctx.db, t.recipientId);
  if (!d?.confirmedAt) fail("CONFLICT", "payout_number_missing");
  if ((await payments.availableMinor()) < t.amountMinor) fail("CONFLICT", "payout_balance_low");

  const id = nanoid();
  try {
    await ctx.db.insert(gatewayPayouts).values({ id, kind, payoutId, recipientId: t.recipientId, msisdn: d.msisdn, amountMinor: t.amountMinor, createdBy: adminId });
  } catch {
    const raced = await transferFor(ctx.db, kind, payoutId);
    if (raced && raced.status !== "failed") return raced;
    fail("CONFLICT", "wrong_status");
  }
  let p: GatewayPayout;
  try {
    p = await payments.requestPayout({ idempotencyKey: id, amountMinor: t.amountMinor, receiver: d.msisdn, description: `Lakay ${kind} ${payoutId}` });
    await ctx.db.update(gatewayPayouts).set({ gatewayId: p.id, status: "processing" }).where(eq(gatewayPayouts.id, id));
  } catch (e) {
    await ctx.db.update(gatewayPayouts).set({ status: "failed", failureReason: e instanceof Error ? e.message.slice(0, 300) : "refused" }).where(eq(gatewayPayouts.id, id));
    notifyAdminsPayoutFailed(ctx, id);
    fail("CONFLICT", "payout_refused");
  }
  // A transfer that errors here may still go through: reconciliation will tell.
  try { p = await payments.transferPayout(p.id); } catch { /* stays processing */ }
  await apply(ctx, id, p);
  return (await transferFor(ctx.db, kind, payoutId))!;
}

/** Records what Icone Pay says about one transfer. Idempotent. */
async function apply(ctx: Ctx, transferId: string, p: GatewayPayout) {
  const [g] = await ctx.db.select().from(gatewayPayouts).where(eq(gatewayPayouts.id, transferId));
  if (!g || g.status === "paid" || g.status === "failed") return;
  if (p.status === "failed" || p.status === "cancelled") {
    await ctx.db.update(gatewayPayouts).set({ status: "failed", failureReason: (p.failureReason ?? p.status).slice(0, 300) })
      .where(and(eq(gatewayPayouts.id, g.id), inArray(gatewayPayouts.status, ["requested", "processing"])));
    notifyAdminsPayoutFailed(ctx, g.id);
    return;
  }
  if (p.status !== "paid") return;
  const now = Date.now(), reference = p.moncashTransactionId || `icone-payout-${p.id}`;
  const table = g.kind === "company" ? "company_payouts" : "manual_payouts", from = g.kind === "company" ? "approved" : "draft";
  const c = ctx.db.$client;
  await c.batch([
    c.prepare(`UPDATE gateway_payouts SET status='paid', moncash_transaction_id=?, updated_at=? WHERE id=? AND status IN ('requested','processing')`).bind(p.moncashTransactionId, now, g.id),
    c.prepare(`UPDATE ${table} SET status='sent', method='online', provider=?, provider_key=?, reference=?, reference_key=?, paid_at=?, version=version+1,
      history=json_insert(history,'$[#]',json_object('version',version+1,'actorId','${SYSTEM}','action','sent','note','','at',?)) WHERE id=? AND status='${from}'`)
      .bind(PROVIDER_NAME, referenceKey(PROVIDER_NAME), reference, referenceKey(reference), now, now, g.payoutId),
  ]);
  const t = await target(ctx.db, g.kind, g.payoutId);
  if (!t.sent) { notifyAdminsPayoutFailed(ctx, g.id); return; } // money left, but the payout changed meanwhile
  if (g.kind === "company") notifyCompanyPayoutChanged(ctx, g.payoutId, SYSTEM);
  else notifyFundPayoutSent(ctx, g.payoutId, SYSTEM);
}

/** Asks Icone Pay about every transfer still in flight (payout webhooks, admin refresh). */
export async function reconcilePayouts(ctx: Ctx) {
  const payments = ctx.payments;
  if (!payments) return 0;
  const open = await ctx.db.select().from(gatewayPayouts).where(inArray(gatewayPayouts.status, ["requested", "processing"])).limit(50);
  let changed = 0;
  for (const g of open) {
    if (g.gatewayId == null) continue;
    const p = await payments.payoutStatus(g.gatewayId).catch(() => null);
    if (p && p.status !== "requested" && p.status !== "approved" && p.status !== "processing") { await apply(ctx, g.id, p); changed++; }
  }
  return changed;
}
