/**
 * Where a notification opens, from the flat data every push and inbox item carries
 * (Beeper `metadata`: `kind`, `url`, ids). Only paths this app knows are ever opened:
 * a notification can never send the user to an external URL or an arbitrary screen.
 */
const ID = /^[\w-]{1,64}$/;

export const NOTIFICATIONS_PATH = "/notifications";

export function notificationPath(data: Record<string, unknown> | null | undefined): string {
  const id = (key: string) => {
    const value = data?.[key];
    return typeof value === "string" && ID.test(value) ? value : null;
  };
  switch (data?.kind) {
    case "cleanup_confirm_needed":
    case "cleanup_verified":
    case "cleanup_report_cleaned":
    case "cleanup_rejected": {
      const cleanupId = id("cleanupId");
      if (cleanupId) return `/cleanup/${cleanupId}`;
      break;
    }
  }
  // A kind this build does not know yet: its URL, if it is one of the known shapes.
  const url = data?.url;
  if (typeof url === "string" && /^\/cleanup\/[\w-]{1,64}$/.test(url)) return url;
  return NOTIFICATIONS_PATH;
}

/** True for data that came from a Lakay server notification (not a local reminder). */
export function isServerNotification(data: Record<string, unknown> | null | undefined): boolean {
  return typeof data?.kind === "string" && data.kind !== "cleanup-reminder" && ("url" in data || "cleanupId" in data);
}
