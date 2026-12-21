import { cleanupParticipants, cleanups, reports, type Db } from "@lakay/db";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { notify, type Notice, type NotifyContext } from "../lib/notifications";

/**
 * Cleanup notifications. Each one is sent in the background (see `notify`) and never
 * to the person whose action caused it: they already see the result on their screen.
 */
type Ctx = NotifyContext & { db: Db };

const path = (cleanupId: string) => `/cleanup/${cleanupId}` as const;

async function loadCleanup(db: Db, cleanupId: string) {
  const [cleanup] = await db.select().from(cleanups).where(eq(cleanups.id, cleanupId));
  return cleanup;
}

/**
 * The organizer submitted the AFTER photo and it is not verified yet: the participants
 * who have not confirmed are what it is waiting for.
 */
export function notifyConfirmationNeeded(ctx: Ctx, cleanupId: string, actorId: string) {
  notify(ctx, async () => {
    const cleanup = await loadCleanup(ctx.db, cleanupId);
    if (!cleanup || cleanup.status !== "submitted") return [];
    const waiting = await ctx.db.select({ userId: cleanupParticipants.userId }).from(cleanupParticipants)
      .where(and(eq(cleanupParticipants.cleanupId, cleanupId), isNull(cleanupParticipants.confirmedAt)));
    return [{
      kind: "cleanup_confirm_needed",
      recipients: waiting.map((p) => p.userId).filter((id) => id !== actorId && id !== cleanup.organizerId),
      title: "Konfime ou te la",
      body: `${cleanup.title}: òganizatè a voye foto APRE a. Konfime ou te la pou netwayaj la ka verifye.`,
      path: path(cleanupId),
      data: { cleanupId },
      key: `cleanup-confirm-needed:${cleanupId}`,
      androidChannel: "cleanups",
    }];
  });
}

/** Verified and paid: everyone who was there, and whoever reported the spot. */
export function notifyCleanupVerified(ctx: Ctx, cleanupId: string, actorId: string) {
  notify(ctx, async () => {
    const cleanup = await loadCleanup(ctx.db, cleanupId);
    if (!cleanup || cleanup.status !== "verified") return [];
    const confirmed = await ctx.db.select({ userId: cleanupParticipants.userId }).from(cleanupParticipants)
      .where(and(eq(cleanupParticipants.cleanupId, cleanupId), isNotNull(cleanupParticipants.confirmedAt)));
    const attendees = new Set([cleanup.organizerId, ...confirmed.map((p) => p.userId)]);
    attendees.delete(actorId);
    const notices: Notice[] = [{
      kind: "cleanup_verified",
      recipients: [...attendees],
      title: "Netwayaj la verifye! 🎉",
      body: `${cleanup.title} verifye. Mèsi pou travay ou! Gade pwen ou yo nan pwofil ou.`,
      path: path(cleanupId),
      data: { cleanupId },
      key: `cleanup-verified:${cleanupId}`,
      androidChannel: "cleanups",
    }];
    if (cleanup.reportId) {
      const [report] = await ctx.db.select({ userId: reports.userId }).from(reports).where(eq(reports.id, cleanup.reportId));
      // Someone who also attended already has the notice above.
      if (report && report.userId !== actorId && !attendees.has(report.userId)) {
        notices.push({
          kind: "cleanup_report_cleaned",
          recipients: [report.userId],
          title: "Kote ou te siyale a pwòp!",
          body: `${cleanup.title} netwaye kote ou te siyale a. Mèsi paske ou te di nou!`,
          path: path(cleanupId),
          data: { cleanupId, reportId: cleanup.reportId },
          key: `cleanup-report-cleaned:${cleanupId}`,
          androidChannel: "cleanups",
        });
      }
    }
    return notices;
  });
}

/** An admin rejected it: the organizer needs the reason. */
export function notifyCleanupRejected(ctx: Ctx, cleanupId: string, actorId: string) {
  notify(ctx, async () => {
    const cleanup = await loadCleanup(ctx.db, cleanupId);
    if (!cleanup || cleanup.status !== "rejected" || cleanup.organizerId === actorId) return [];
    return [{
      kind: "cleanup_rejected",
      recipients: [cleanup.organizerId],
      title: "Netwayaj la pa aksepte",
      body: `${cleanup.title}: ${cleanup.reviewReason ?? "Gade detay yo nan aplikasyon an."}`,
      path: path(cleanupId),
      data: { cleanupId },
      key: `cleanup-rejected:${cleanupId}`,
      androidChannel: "cleanups",
    }];
  });
}
