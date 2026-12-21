/**
 * Pure helpers for paying through Icone Pay (docs/ICONE_PAY_PLAN.md). The app never
 * decides that something is paid: it opens the checkout, then asks the API what the
 * webhook recorded, for a short while.
 */
export type ReturnResult = "success" | "cancel";
export type AttemptStatus = "started" | "paid" | "failed" | "unapplied" | "refunded";
export type PayState = "idle" | "opening" | "waiting" | "paid" | "unapplied" | "failed" | "cancelled" | "timeout";

/** Where the API's return page sends the customer: `lakay://pay/{attemptId}?result=…`. */
export const RETURN_URL = "lakay://pay";
export const POLL_EVERY_MS = 2000;
export const POLL_FOR_MS = 30_000;

/** Reads `lakay://pay/{id}?result=success|cancel`; anything else is null. */
export function returnedPayment(url: string | null | undefined): { attemptId: string; result: ReturnResult } | null {
  if (!url) return null;
  const match = /^lakay:\/\/\/?pay\/([A-Za-z0-9_-]{1,64})(?:\?(.*))?$/.exec(url);
  if (!match) return null;
  const result = new URLSearchParams(match[2] ?? "").get("result") === "success" ? "success" : "cancel";
  return { attemptId: match[1]!, result };
}

/**
 * What to show after one look at the attempt. A cancelled checkout whose payment is
 * still unknown is "cancelled" at once; otherwise keep asking until the webhook lands.
 */
export function nextState(status: AttemptStatus, returned: ReturnResult | null, elapsedMs: number): PayState {
  if (status === "paid") return "paid";
  if (status === "unapplied" || status === "refunded") return "unapplied";
  if (status === "failed") return "failed";
  if (returned === "cancel") return "cancelled";
  return elapsedMs >= POLL_FOR_MS ? "timeout" : "waiting";
}

export const isFinal = (state: PayState) => state !== "opening" && state !== "waiting";
