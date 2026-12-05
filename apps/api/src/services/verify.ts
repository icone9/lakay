import {
  cleanupParticipants,
  cleanups,
  reports,
  users,
  type Db,
} from "@lakay/db";
import { LIMITS } from "@lakay/db/rules";
import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { award, countToday } from "./points";

/**
 * Verifies a submitted cleanup once enough participants confirmed being there, and
 * pays everyone. Called after every confirmation and after the organizer submits;
 * safe to call any number of times.
 */
export async function tryAutoVerify(db: Db, cleanupId: string): Promise<boolean> {
  const confirmed = await db
    .select({ userId: cleanupParticipants.userId })
    .from(cleanupParticipants)
    .innerJoin(cleanups, eq(cleanups.id, cleanupParticipants.cleanupId))
    .where(
      and(
        eq(cleanupParticipants.cleanupId, cleanupId),
        isNotNull(cleanupParticipants.confirmedAt),
        ne(cleanupParticipants.userId, cleanups.organizerId),
      ),
    );
  if (confirmed.length < LIMITS.confirmationsToVerify) return false;
  return verifyCleanup(db, cleanupId, null);
}

/**
 * Moves a submitted cleanup to verified and pays out. `verifiedBy` is the admin, or
 * null for participant consensus.
 *
 * The status flip is a conditional UPDATE: of two requests racing to verify the same
 * cleanup only one gets a row back, and only that one pays. Payment itself is also
 * idempotent (see `award`), so a crash halfway is fixed by verifying again.
 */
export async function verifyCleanup(
  db: Db,
  cleanupId: string,
  verifiedBy: string | null,
  now = new Date(),
): Promise<boolean> {
  const [cleanup] = await db
    .update(cleanups)
    .set({
      status: "verified", verifiedAt: now, verifiedBy,
      ...(verifiedBy ? { reviewedBy: verifiedBy, reviewedAt: now, reviewReason: null } : {}),
    })
    .where(and(eq(cleanups.id, cleanupId), eq(cleanups.status, "submitted")))
    .returning();
  if (!cleanup) return false;

  await payCleanup(db, cleanup.id, now);
  return true;
}

export async function payCleanup(db: Db, cleanupId: string, now = new Date()) {
  const [cleanup] = await db
    .select()
    .from(cleanups)
    .where(eq(cleanups.id, cleanupId));
  if (!cleanup || cleanup.status !== "verified") return;

  const confirmed = await db
    .select({ userId: cleanupParticipants.userId })
    .from(cleanupParticipants)
    .where(
      and(
        eq(cleanupParticipants.cleanupId, cleanupId),
        isNotNull(cleanupParticipants.confirmedAt),
      ),
    );

  // The organizer was on site for both photos, so they always count as attending.
  const attendees = new Set(confirmed.map((c) => c.userId));
  attendees.add(cleanup.organizerId);

  const communityOf = await communitiesOf(db, [...attendees]);

  for (const userId of attendees) {
    // Daily cap on paid attendance. Being over it still leaves the confirmation on
    // record (it counts for stats and for verifying), it just isn't paid.
    if ((await countToday(db, userId, "cleanupAttended", now)) >= LIMITS.paidCleanupsPerDay) {
      continue;
    }
    await award(db, {
      userId,
      communityId: communityOf.get(userId) ?? null,
      reason: "cleanupAttended",
      sourceId: cleanupId,
    });
  }

  await award(db, {
    userId: cleanup.organizerId,
    communityId: communityOf.get(cleanup.organizerId) ?? null,
    reason: "cleanupOrganized",
    sourceId: cleanupId,
  });

  if (cleanup.reportId) {
    const [report] = await db
      .update(reports)
      .set({ status: "cleaned" })
      .where(eq(reports.id, cleanup.reportId))
      .returning();
    if (report) {
      const reporterCommunity = await communitiesOf(db, [report.userId]);
      await award(db, {
        userId: report.userId,
        communityId: reporterCommunity.get(report.userId) ?? null,
        reason: "reportCleaned",
        sourceId: report.id,
      });
    }
  }
}

export async function communitiesOf(db: Db, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, string | null>();
  const rows = await db
    .select({ id: users.id, communityId: users.communityId })
    .from(users)
    .where(inArray(users.id, userIds));
  return new Map(rows.map((r) => [r.id, r.communityId]));
}
