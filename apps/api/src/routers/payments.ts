import { paymentAttempts } from "@lakay/db";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure, fail, protectedProcedure, router } from "../lib/trpc";
import { confirmDestination, destinationOf, reconcilePayouts, sendPayout, setDestination, transferFor } from "../services/payouts";
import { MAX_CONTRIBUTION, MIN_CONTRIBUTION, startContribution, startInvoicePayment } from "../services/online-payments";

const id = z.string().min(1).max(64);
/** A transfer as the app sees it: the number is masked but for its last digits. */
const view = (g: { id: string; status: string; amountMinor: number; msisdn: string; moncashTransactionId: string | null; failureReason: string; updatedAt: Date }) =>
  ({ id: g.id, status: g.status, amountMinor: g.amountMinor, receiver: `•••• ${g.msisdn.slice(-4)}`, moncashTransactionId: g.moncashTransactionId, failureReason: g.failureReason, updatedAt: g.updatedAt });

/** Online payments through Icone Pay. Recording happens only in the webhook. */
export const paymentsRouter = router({
  /** Opens (or reuses) a checkout for the caller's accepted invoice. */
  startInvoice: protectedProcedure.input(z.object({ invoiceId: id })).mutation(({ ctx, input }) =>
    startInvoicePayment(ctx, ctx.user.id, input.invoiceId)),

  /** A donation to an approved campaign, or to Lakay operations (campaignId null). */
  startContribution: protectedProcedure.input(z.object({
    campaignId: id.nullable(), amountMinor: z.number().int().min(MIN_CONTRIBUTION).max(MAX_CONTRIBUTION), donorName: z.string().trim().max(80).default(""),
  })).mutation(({ ctx, input }) => startContribution(ctx, ctx.user.id, input)),

  /** What happened to the caller's own checkout (the app polls this after returning). */
  attempt: protectedProcedure.input(z.object({ id })).query(async ({ ctx, input }) => {
    const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, input.id));
    if (!a || a.payerId !== ctx.user.id) fail("NOT_FOUND", "not_found");
    return { id: a.id, purpose: a.purpose, targetId: a.targetId, status: a.status, amountMinor: a.amountMinor };
  }),

  /** The caller's MonCash number for payouts. */
  destination: protectedProcedure.query(async ({ ctx }) => {
    const d = await destinationOf(ctx.db, ctx.user.id);
    return d ? { msisdn: d.msisdn, confirmed: Boolean(d.confirmedAt), codeSent: !d.confirmedAt && Boolean(d.codeExpiresAt) } : null;
  }),
  setDestination: protectedProcedure.input(z.object({ msisdn: z.string().trim().min(8).max(20) })).mutation(({ ctx, input }) => setDestination(ctx, ctx.user.id, input.msisdn)),
  confirmDestination: protectedProcedure.input(z.object({ code: z.string().trim().regex(/^\d{6}$/) })).mutation(({ ctx, input }) => confirmDestination(ctx, ctx.user.id, input.code)),

  /** "Voye ak MonCash" for an approved company payout or a reserved campaign payout. */
  sendPayout: adminProcedure.input(z.object({ kind: z.enum(["company", "fund"]), payoutId: id })).mutation(async ({ ctx, input }) =>
    view(await sendPayout(ctx, ctx.user.id, input.kind, input.payoutId))),

  /** The latest MonCash transfer for a payout, for an admin or its recipient. */
  transfer: protectedProcedure.input(z.object({ kind: z.enum(["company", "fund"]), payoutId: id })).query(async ({ ctx, input }) => {
    const g = await transferFor(ctx.db, input.kind, input.payoutId);
    if (g && ctx.user.role !== "admin" && g.recipientId !== ctx.user.id) fail("NOT_FOUND", "not_found");
    return g ? view(g) : null;
  }),

  /** Asks Icone Pay about transfers still in flight. */
  refreshPayouts: adminProcedure.mutation(async ({ ctx }) => ({ changed: await reconcilePayouts(ctx) })),

  /** Money that arrived but could not be applied, oldest first: each needs a refund. */
  unapplied: adminProcedure.input(z.object({ cursor: id.optional() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select({
      id: paymentAttempts.id, purpose: paymentAttempts.purpose, targetId: paymentAttempts.targetId, payerId: paymentAttempts.payerId,
      amountMinor: paymentAttempts.amountMinor, orderId: paymentAttempts.orderId, note: paymentAttempts.note, updatedAt: paymentAttempts.updatedAt,
    }).from(paymentAttempts)
      .where(and(eq(paymentAttempts.status, "unapplied"), input.cursor ? gt(paymentAttempts.id, input.cursor) : undefined))
      .orderBy(asc(paymentAttempts.id)).limit(21);
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }),

  /** After refunding it in the Icone Pay dashboard. */
  markRefunded: adminProcedure.input(z.object({ id, note: z.string().trim().min(10).max(700) })).mutation(async ({ ctx, input }) => {
    const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, input.id));
    if (!a) fail("NOT_FOUND", "not_found");
    if (a.payerId === ctx.user.id) fail("FORBIDDEN", "billing_independent");
    if (a.status === "refunded") return { id: a.id };
    const rows = await ctx.db.update(paymentAttempts).set({ status: "refunded", note: input.note, resolvedBy: ctx.user.id })
      .where(and(eq(paymentAttempts.id, a.id), inArray(paymentAttempts.status, ["unapplied"]))).returning({ id: paymentAttempts.id });
    if (!rows.length) fail("CONFLICT", "wrong_status");
    return rows[0]!;
  }),
});
