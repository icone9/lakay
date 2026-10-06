/**
 * What the offline queue does with a failed send. Pure, so it's testable without a
 * phone: `drop` removes the report (retrying can never succeed), `wait` keeps it and
 * stops this flush (try again on the next signal / app open / sign-in).
 */
export type FailureAction = "drop" | "wait";

const PERMANENT_TRPC = new Set(["BAD_REQUEST", "CONFLICT", "FORBIDDEN", "NOT_FOUND"]);

export function trpcFailureAction(code: string | undefined): FailureAction {
  return code && PERMANENT_TRPC.has(code) ? "drop" : "wait";
}

/** A report that has failed this many times without a network error is abandoned. */
export const MAX_ATTEMPTS = 8;

export function newClientId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${random}`;
}
