export type ReminderCleanup = { id: string; title: string; startsAt: string | Date; status: string };
export type CleanupReminder = { identifier: string; cleanupId: string; title: string; at: number; hours: number };
export const REMINDER_PREFIX = "lakay-cleanup:";

/** Deterministic identifiers make retries safe and changed dates replace old reminders. */
export function reminderPlan(accountId: string, events: ReminderCleanup[], enabled: string[], now = Date.now()): CleanupReminder[] {
  const wanted = new Set(enabled);
  return events.flatMap((event) => {
    if (!wanted.has(event.id) || event.status !== "planned") return [];
    const startsAt = new Date(event.startsAt).getTime();
    if (!Number.isFinite(startsAt)) return [];
    return [24, 1].flatMap((hours) => {
      const at = startsAt - hours * 3_600_000;
      return at > now ? [{
        identifier: `${REMINDER_PREFIX}${accountId}:${event.id}:${startsAt}:${hours}`,
        cleanupId: event.id, title: event.title, at, hours,
      }] : [];
    });
  }).sort((a, b) => a.at - b.at).slice(0, 60); // Leave room under iOS's 64 pending-notification limit.
}

/** Only cleanup routes can be resumed after sign-in; never accept external redirects. */
export function cleanupReturnPath(value: unknown): `/cleanup/${string}` | null {
  return typeof value === "string" && /^\/cleanup\/[\w-]{1,64}$/.test(value)
    ? value as `/cleanup/${string}` : null;
}
