import { IconePaySDK, verifyWebhook, type WebhookEvent } from "icone-pay-sdk";
import type { Config } from "./config";

/**
 * The payment gateway, behind an interface so tests and local development use a fake.
 * Production: Icone Pay (`icone-pay-sdk`). Every amount here is in HTG centimes, like
 * the rest of Lakay; the SDK takes HTG as a decimal and the conversion happens only here.
 */
export type CheckoutRequest = {
  /** Our attempt id; Icone Pay echoes `lk_{attemptId}` back as `referenceId`. */
  attemptId: string;
  amountMinor: number;
  /** Shown on the hosted checkout. Never an address or phone number. */
  label: string;
  successUrl: string;
  cancelUrl: string;
};

export type GatewayEvent = {
  event: WebhookEvent["event"];
  status: WebhookEvent["status"];
  orderId: string;
  referenceId: string;
  /** Presentment amount in centimes, and its currency. */
  amountMinor: number;
  currency: string;
};

export type GatewayTransaction = { status: "pending" | "success" | "failed"; referenceId: string; amountMinor: number; currency: string };

export type GatewayPayout = {
  id: number;
  status: "requested" | "approved" | "processing" | "paid" | "failed" | "cancelled";
  moncashTransactionId: string | null;
  failureReason: string | null;
};

export interface Payments {
  kind: "icone" | "dev";
  /** Returns the hosted checkout URL. Throws when the gateway refuses. */
  checkout(request: CheckoutRequest): Promise<string>;
  /** Asks the gateway again about one transaction (null: unknown to it). */
  transaction(orderId: string): Promise<GatewayTransaction | null>;
  /** Checks the webhook signature over the RAW body; throws when it does not match. */
  verify(rawBody: string, signature: string | null): GatewayEvent;
  /** Money out. What can be paid out right now, in centimes. */
  availableMinor(): Promise<number>;
  /** Reserves a MonCash payout; a repeat with the same key returns the same payout. */
  requestPayout(r: { idempotencyKey: string; amountMinor: number; receiver: string; description: string }): Promise<GatewayPayout>;
  /** Executes a requested payout (idempotent: a paid one stays paid). */
  transferPayout(id: number): Promise<GatewayPayout>;
  payoutStatus(id: number): Promise<GatewayPayout | null>;
}

const asPayout = (p: { id: number; status: GatewayPayout["status"]; moncashTransactionId: string | null; failureReason: string | null }): GatewayPayout =>
  ({ id: p.id, status: p.status, moncashTransactionId: p.moncashTransactionId, failureReason: p.failureReason });

/** How Icone Pay appears as `provider` on Lakay's money records. */
export const PROVIDER_NAME = "Icone Pay";
export const REFERENCE_PREFIX = "lk_";
export const reference = (attemptId: string) => `${REFERENCE_PREFIX}${attemptId}`;
export const attemptIdOf = (referenceId: string) =>
  referenceId.startsWith(REFERENCE_PREFIX) ? referenceId.slice(REFERENCE_PREFIX.length) : null;

/** HTG decimal → centimes, robust to float noise (1000.01 * 100 = 100000.99999…). */
export const toMinor = (amount: number) => Math.round(amount * 100);

export function createPayments(config: Config): Payments {
  if (config.ICONE_PAY_API_KEY && config.ICONE_PAY_SIGNING_SECRET) {
    return iconePayments(config.ICONE_PAY_API_KEY, config.ICONE_PAY_SIGNING_SECRET, config.ICONE_PAY_MODE ?? "test");
  }
  if (config.NODE_ENV === "production") throw new Error("Icone Pay is not configured");
  return devPayments(config.APP_URL);
}

export function iconePayments(apiKey: string, secret: string, mode: "test" | "live"): Payments {
  let client: IconePaySDK | undefined;
  // Built on first use, never at module scope: on Workers the key isn't known then.
  // The SDK calls `this.fetchFn(...)` with itself as `this`, which Workers rejects
  // ("Illegal invocation"); a plain wrapper avoids it. Same fix as KMarkets.
  const sdk = () => (client ??= new IconePaySDK(apiKey, { fetchFn: (input, init) => fetch(input, init) }));
  return {
    kind: "icone",
    async checkout(r) {
      const amount = r.amountMinor / 100;
      const res = await sdk().initPayment({
        action: "lakay",
        referenceId: reference(r.attemptId),
        amount,
        currency: "htg",
        paymentCurrency: "htg",
        items: [{ name: r.label, quantity: 1, unitPrice: amount, currency: "htg" }],
        successUrl: r.successUrl,
        cancelUrl: r.cancelUrl,
        mode,
      });
      if (res.error || !res.url) throw new Error(`Icone Pay refused the checkout: ${res.message}`);
      return res.url;
    },
    async transaction(orderId) {
      const res = await sdk().getTransaction(orderId);
      const t = res.transaction;
      if (res.error || !t) return null;
      return { status: t.status, referenceId: t.referenceId, amountMinor: toMinor(t.amount), currency: t.currency };
    },
    verify(rawBody, signature) {
      const e = verifyWebhook(rawBody, signature, secret);
      return { event: e.event, status: e.status, orderId: String(e.orderId), referenceId: String(e.referenceId), amountMinor: toMinor(Number(e.amount)), currency: String(e.currency) };
    },
    async availableMinor() {
      const res = await sdk().getBalance();
      if (res.error || !res.balance) throw new Error(`Icone Pay balance unavailable: ${res.message}`);
      return toMinor(res.balance.available);
    },
    async requestPayout(r) {
      const res = await sdk().requestPayout({ amount: r.amountMinor / 100, receiver: r.receiver, description: r.description, idempotencyKey: r.idempotencyKey });
      if (res.error || !res.payout) throw new Error(`Icone Pay refused the payout: ${res.message}`);
      return asPayout(res.payout);
    },
    async transferPayout(id) {
      const res = await sdk().transferPayout(id);
      if (res.error || !res.payout) throw new Error(`Icone Pay transfer failed: ${res.message}`);
      return asPayout(res.payout);
    },
    async payoutStatus(id) {
      const res = await sdk().getPayout(id);
      return res.error || !res.payout ? null : asPayout(res.payout);
    },
  };
}

/**
 * Local development without Icone Pay keys: the "checkout" is a page on this API
 * (`/pay/dev/:attemptId`) with Pay and Cancel. Paying settles the attempt directly,
 * like a verified webhook would. Never used in production (createPayments throws).
 */
let devPayoutSeq = Date.now() % 1_000_000;
export function devPayments(appUrl: string): Payments {
  return {
    kind: "dev",
    async checkout(r) { return `${appUrl}/pay/dev/${encodeURIComponent(r.attemptId)}`; },
    async transaction() { return null; },
    verify() { throw new Error("The development gateway has no webhooks"); },
    // Payouts "succeed" at once, with a fake MonCash id. No money moves.
    async availableMinor() { return 1_000_000_000; },
    async requestPayout() { const id = ++devPayoutSeq; return { id, status: "requested", moncashTransactionId: null, failureReason: null }; },
    async transferPayout(id) { return { id, status: "paid", moncashTransactionId: `dev-moncash-${id}`, failureReason: null }; },
    async payoutStatus(id) { return { id, status: "paid", moncashTransactionId: `dev-moncash-${id}`, failureReason: null }; },
  };
}
