/**
 * Where a notification opens, from the flat data every push and inbox item carries
 * (Beeper `metadata`: `kind`, `url`, ids). Only paths this app knows are ever opened:
 * a notification can never send the user to an external URL or an arbitrary screen.
 */
const ID = "[\\w-]{1,64}";

/** Every screen a server notification may open. Anything else stays in the inbox. */
const ALLOWED = [
  `/cleanup/${ID}`,
  `/report/${ID}`,
  `/campaigns/${ID}`,
  `/claims/${ID}`,
  `/providers/${ID}`,
  `/invoices/${ID}`,
  `/households/${ID}`,
  `/company-payouts/${ID}`,
  `/payouts/${ID}`,
  `/admin/review/${ID}`,
  "/admin/providers",
].map((pattern) => new RegExp(`^${pattern}$`));

export const NOTIFICATIONS_PATH = "/notifications";

export function notificationPath(data: Record<string, unknown> | null | undefined): string {
  const url = data?.url;
  if (typeof url === "string" && ALLOWED.some((pattern) => pattern.test(url))) return url;
  // Older cleanup notices carry only the id.
  const cleanupId = data?.cleanupId;
  if (typeof cleanupId === "string" && new RegExp(`^${ID}$`).test(cleanupId)) return `/cleanup/${cleanupId}`;
  return NOTIFICATIONS_PATH;
}

/** True for data that came from a Lakay server notification (not a local reminder). */
export function isServerNotification(data: Record<string, unknown> | null | undefined): boolean {
  return typeof data?.kind === "string" && data.kind !== "cleanup-reminder" && ("url" in data || "cleanupId" in data);
}
