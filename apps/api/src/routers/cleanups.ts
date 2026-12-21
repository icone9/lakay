import { publicCleanupQueries } from "./public-cleanups";
import {
  cleanupParticipants,
  cleanups,
  DISPOSAL_METHODS,
  photos,
  pointTransactions,
  reports,
  sites,
  teams,
  users,
  type Cleanup,
} from "@lakay/db";
import { distanceM, LIMITS } from "@lakay/db/rules";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lte, sum, gt, or } from "drizzle-orm";
import { communeAt } from "@lakay/db/places";
import { nanoid } from "nanoid";
import { assertTeamOrganizer } from "../services/teams";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import { bounds, inHaiti, latLng } from "../lib/geo";
import {
  adminProcedure,
  fail,
  protectedProcedure,
  publicProcedure,
  router,
} from "../lib/trpc";
import type { Context } from "../lib/context";
import { assertPhotoUsable } from "../services/photos";
import { notifyCleanupRejected, notifyCleanupVerified, notifyConfirmationNeeded } from "../services/cleanup-notices";
import { notifyAdminsCleanupSubmitted } from "../services/notices";
import { tryAutoVerify, verifyCleanup } from "../services/verify";

const ACTIVE_STATUSES = ["planned", "active", "submitted"] as const;
const VERIFIED_VISIBLE_MS = 30 * 24 * 60 * 60 * 1000;

async function loadCleanup(ctx: Context, id: string): Promise<Cleanup> {
  const [cleanup] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, id));
  if (!cleanup) fail("NOT_FOUND", "not_found");
  return cleanup;
}

function assertNear(
  site: { lat: number; lng: number },
  at: { lat: number; lng: number },
  radiusM: number,
) {
  if (distanceM(site, at) > radiusM) fail("FORBIDDEN", "too_far");
}

const listColumns = {
  id: cleanups.id,
  title: cleanups.title,
  teamId: cleanups.teamId,
  lat: cleanups.lat,
  lng: cleanups.lng,
  startsAt: cleanups.startsAt,
  status: cleanups.status,
  communityId: cleanups.communityId,
};

export const cleanupsRouter = router({
  ...publicCleanupQueries,
  create: protectedProcedure
    .input(
      z.object({
        title: z.string().trim().min(3).max(80),
        description: z.string().trim().max(1000).optional(),
        ...latLng,
        startsAt: z.number().int(),
        reportId: z.string().optional(),
        teamId: z.string().min(1).max(64).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, user } = ctx;
      if (input.teamId) await assertTeamOrganizer(db, input.teamId, user.id);
      if (!inHaiti(input.lat, input.lng)) fail("BAD_REQUEST", "outside_haiti");
      if (input.startsAt < Date.now() - 60 * 60 * 1000) {
        fail("BAD_REQUEST", "starts_in_past");
      }

      const [open] = await db
        .select({ n: count() })
        .from(cleanups)
        .where(
          and(
            eq(cleanups.organizerId, user.id),
            inArray(cleanups.status, ["planned", "active"]),
          ),
        );
      if ((open?.n ?? 0) >= LIMITS.openCleanupsPerOrganizer) {
        fail("TOO_MANY_REQUESTS", "cleanup_limit");
      }

      const cleanupId = nanoid();
      // Claim the report, link the team, and enroll the organizer in one D1 transaction.
      // Permission and quota predicates are rechecked inside the write for races.
      const result = await db.$client.batch([
        db.$client.prepare(`INSERT INTO cleanups (id, organizer_id, community_id, report_id, team_id, title, description, lat, lng, starts_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE
          (? IS NULL OR EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id = t.id
            WHERE t.id = ? AND m.user_id = ? AND m.status = 'active' AND (t.owner_id = ? OR m.role = 'organizer'))) AND
          (? IS NULL OR EXISTS (SELECT 1 FROM reports WHERE id = ? AND status = 'open')) AND
          (SELECT COUNT(*) FROM cleanups WHERE organizer_id = ? AND status IN ('planned', 'active')) < ? RETURNING id`)
          .bind(cleanupId, user.id, communeAt(input).slug, input.reportId ?? null, input.teamId ?? null,
            input.title, input.description || null, input.lat, input.lng, input.startsAt,
            input.teamId ?? null, input.teamId ?? null, user.id, user.id,
            input.reportId ?? null, input.reportId ?? null, user.id, LIMITS.openCleanupsPerOrganizer),
        db.$client.prepare(`UPDATE reports SET status = 'planned' WHERE id = ? AND status = 'open'
          AND EXISTS (SELECT 1 FROM cleanups WHERE id = ?)`).bind(input.reportId ?? null, cleanupId),
        db.$client.prepare(`INSERT INTO cleanup_participants (cleanup_id, user_id)
          SELECT ?, ? WHERE EXISTS (SELECT 1 FROM cleanups WHERE id = ?)`).bind(cleanupId, user.id, cleanupId),
      ]);
      if (!result[0]?.results.length) {
        if (input.teamId) await assertTeamOrganizer(db, input.teamId, user.id);
        if (input.reportId) {
          const [report] = await db.select({ status: reports.status }).from(reports).where(eq(reports.id, input.reportId));
          if (report?.status !== 'open') fail("CONFLICT", "report_taken");
        }
        fail("TOO_MANY_REQUESTS", "cleanup_limit");
      }
      return { id: cleanupId };
    }),

  /** Map pins. */
  inBounds: publicProcedure.input(bounds).query(({ ctx, input }) =>
    ctx.db
      .select(listColumns)
      .from(cleanups)
      .where(
        and(
          gte(cleanups.lat, input.minLat),
          lte(cleanups.lat, input.maxLat),
          gte(cleanups.lng, input.minLng),
          lte(cleanups.lng, input.maxLng),
          inArray(cleanups.status, [...ACTIVE_STATUSES, "verified"]),
          gte(cleanups.startsAt, new Date(Date.now() - VERIFIED_VISIBLE_MS)),
        ),
      )
      .limit(300),
  ),

  /** Only the viewer's joined, future events are eligible for device reminders. */
  mineUpcoming: protectedProcedure.input(z.object({ accountId: z.string() })).query(({ ctx, input }) => {
    if (input.accountId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    return ctx.db
      .select(listColumns)
      .from(cleanups)
      .innerJoin(cleanupParticipants, eq(cleanupParticipants.cleanupId, cleanups.id))
      .where(and(
        eq(cleanupParticipants.userId, ctx.user.id),
        eq(cleanups.status, "planned"),
        gt(cleanups.startsAt, new Date()),
      ))
      .orderBy(asc(cleanups.startsAt))
      .limit(100);
  }),

  /** A stable, paginated review queue. Authorization lives on the server. */
  reviewQueue: adminProcedure.input(z.object({
    cursor: z.object({ createdAt: z.number(), id: z.string() }).optional(),
  })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select({
      ...listColumns,
      organizerId: cleanups.organizerId,
      organizerName: users.name,
      beforePhotoId: cleanups.beforePhotoId,
      afterPhotoId: cleanups.afterPhotoId,
      submittedAt: cleanups.submittedAt,
      createdAt: cleanups.createdAt,
      bagsCollected: cleanups.bagsCollected,
    }).from(cleanups)
      .innerJoin(users, eq(users.id, cleanups.organizerId))
      .where(and(eq(cleanups.status, "submitted"), input.cursor ? or(
        gt(cleanups.createdAt, new Date(input.cursor.createdAt)),
        and(eq(cleanups.createdAt, new Date(input.cursor.createdAt)), gt(cleanups.id, input.cursor.id)),
      ) : undefined))
      .orderBy(asc(cleanups.createdAt), asc(cleanups.id)).limit(21);
    const page = rows.slice(0, 20);
    const keys = await photoKeys(ctx, page.flatMap((r) => [r.beforePhotoId, r.afterPhotoId]));
    const last = page.at(-1);
    return {
      items: page.map(({ beforePhotoId, afterPhotoId, ...r }) => ({
        ...r,
        beforeUrl: beforePhotoId && keys.has(beforePhotoId) ? mediaUrl(ctx.config, keys.get(beforePhotoId)!) : null,
        afterUrl: afterPhotoId && keys.has(afterPhotoId) ? mediaUrl(ctx.config, keys.get(afterPhotoId)!) : null,
      })),
      nextCursor: rows.length > 20 && last ? { createdAt: last.createdAt.getTime(), id: last.id } : null,
    };
  }),

  /** Home feed: what's coming up, soonest first, in one community or everywhere. */
  upcoming: publicProcedure
    .input(z.object({ communityId: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({ ...listColumns, participants: count(cleanupParticipants.userId) })
        .from(cleanups)
        .leftJoin(cleanupParticipants, eq(cleanupParticipants.cleanupId, cleanups.id))
        .where(
          and(
            inArray(cleanups.status, ["planned", "active"]),
            gte(cleanups.startsAt, new Date(Date.now() - 12 * 60 * 60 * 1000)),
            input.communityId ? eq(cleanups.communityId, input.communityId) : undefined,
          ),
        )
        .groupBy(cleanups.id)
        .orderBy(asc(cleanups.startsAt))
        .limit(20);
      return rows;
    }),

  /** Recently verified cleanups — the before/after feed. */
  recent: publicProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        ...listColumns,
        verifiedAt: cleanups.verifiedAt,
        bagsCollected: cleanups.bagsCollected,
        beforeKey: photos.key,
        afterPhotoId: cleanups.afterPhotoId,
      })
      .from(cleanups)
      .innerJoin(photos, eq(photos.id, cleanups.beforePhotoId))
      .where(eq(cleanups.status, "verified"))
      .orderBy(desc(cleanups.verifiedAt))
      .limit(20);
    const afterKeys = await photoKeys(
      ctx,
      rows.map((r) => r.afterPhotoId),
    );
    return rows.map(({ beforeKey, afterPhotoId, ...r }) => ({
      ...r,
      beforeUrl: mediaUrl(ctx.config, beforeKey),
      afterUrl: afterPhotoId && afterKeys.get(afterPhotoId)
        ? mediaUrl(ctx.config, afterKeys.get(afterPhotoId)!)
        : null,
    }));
  }),

  get: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      const viewer = await ctx.getUser();

      const participants = await ctx.db
        .select({
          userId: cleanupParticipants.userId,
          name: users.name,
          confirmed: isNotNull(cleanupParticipants.confirmedAt),
        })
        .from(cleanupParticipants)
        .innerJoin(users, eq(users.id, cleanupParticipants.userId))
        .where(eq(cleanupParticipants.cleanupId, cleanup.id))
        .orderBy(asc(cleanupParticipants.joinedAt));

      const [report] = cleanup.reportId
        ? await ctx.db
            .select({ photoId: reports.photoId })
            .from(reports)
            .where(eq(reports.id, cleanup.reportId))
        : [];
      const keys = await photoKeys(ctx, [
        cleanup.beforePhotoId,
        cleanup.afterPhotoId,
        report?.photoId ?? null,
      ]);

      // What this cleanup paid the viewer — the number the celebration shows.
      const [earned] = viewer
        ? await ctx.db
            .select({ total: sum(pointTransactions.amount) })
            .from(pointTransactions)
            .where(
              and(
                eq(pointTransactions.userId, viewer.id),
                eq(pointTransactions.sourceId, cleanup.id),
              ),
            )
        : [];
      const url = (id: string | null) =>
        id && keys.get(id) ? mediaUrl(ctx.config, keys.get(id)!) : null;

      const [disposalSite] = cleanup.disposalSiteId
        ? await ctx.db
            .select({ id: sites.id, name: sites.name, kind: sites.kind })
            .from(sites)
            .where(eq(sites.id, cleanup.disposalSiteId))
        : [];

      const [team] = cleanup.teamId ? await ctx.db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, cleanup.teamId)) : [];
      const organizer = participants.find((p) => p.userId === cleanup.organizerId);
      const me = viewer ? participants.find((p) => p.userId === viewer.id) : undefined;
      const confirmations = participants.filter(
        (p) => p.confirmed && p.userId !== cleanup.organizerId,
      ).length;

      return {
        ...cleanup,
        team: team ?? null,
        organizerName: organizer?.name ?? "",
        beforeUrl: url(cleanup.beforePhotoId),
        afterUrl: url(cleanup.afterPhotoId),
        reportPhotoUrl: url(report?.photoId ?? null),
        disposalSite: disposalSite ?? null,
        participants: participants.map((p) => ({
          userId: p.userId,
          name: p.name,
          confirmed: Boolean(p.confirmed),
        })),
        confirmations,
        confirmationsNeeded: LIMITS.confirmationsToVerify,
        viewer: {
          signedIn: Boolean(viewer),
          needsOnboarding: Boolean(viewer && (!viewer.name || !viewer.communityId)),
          joined: Boolean(me),
          confirmed: Boolean(me?.confirmed),
          isOrganizer: viewer?.id === cleanup.organizerId,
          pointsEarned: Number(earned?.total ?? 0),
        },
      };
    }),

  join: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (!["planned", "active"].includes(cleanup.status)) {
        fail("BAD_REQUEST", "cleanup_closed");
      }
      await ctx.db
        .insert(cleanupParticipants)
        .values({ cleanupId: cleanup.id, userId: ctx.user.id })
        .onConflictDoNothing();
      return { ok: true };
    }),

  leave: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId === ctx.user.id) fail("BAD_REQUEST", "organizer_cannot_leave");
      if (cleanup.status !== "planned") fail("BAD_REQUEST", "cleanup_started");
      await ctx.db
        .delete(cleanupParticipants)
        .where(
          and(
            eq(cleanupParticipants.cleanupId, cleanup.id),
            eq(cleanupParticipants.userId, ctx.user.id),
          ),
        );
      return { ok: true };
    }),

  /** Organizer, on site: posts the BEFORE photo. */
  start: protectedProcedure
    .input(z.object({ id: z.string(), photoId: z.string(), ...latLng }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId !== ctx.user.id) fail("FORBIDDEN", "organizer_only");
      if (cleanup.status !== "planned") fail("BAD_REQUEST", "wrong_status");
      if (Date.now() < cleanup.startsAt.getTime() - LIMITS.earlyStartMs) {
        fail("BAD_REQUEST", "too_early");
      }
      assertNear(cleanup, input, LIMITS.organizerRadiusM);
      await assertPhotoUsable(ctx.db, ctx.user.id, input.photoId);

      const updated = await ctx.db
        .update(cleanups)
        .set({ status: "active", beforePhotoId: input.photoId, startedAt: new Date() })
        .where(and(eq(cleanups.id, cleanup.id), eq(cleanups.status, "planned")))
        .returning({ id: cleanups.id });
      if (updated.length === 0) fail("CONFLICT", "wrong_status");
      return { ok: true };
    }),

  /** Organizer, on site: posts the AFTER photo and the bag count. */
  submit: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        photoId: z.string(),
        bagsCollected: z.number().int().min(0).max(1000),
        /** Where the bags went. A cleanup whose bags stay on the corner doesn't last. */
        disposal: z.enum(DISPOSAL_METHODS),
        disposalSiteId: z.string().optional(),
        ...latLng,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId !== ctx.user.id) fail("FORBIDDEN", "organizer_only");
      if (cleanup.status !== "active") fail("BAD_REQUEST", "wrong_status");
      assertNear(cleanup, input, LIMITS.organizerRadiusM);
      if (input.disposal === "site") {
        const [site] = input.disposalSiteId
          ? await ctx.db.select({ stage: sites.stage }).from(sites).where(eq(sites.id, input.disposalSiteId))
          : [];
        if (!site || site.stage !== "active") fail("BAD_REQUEST", "site_invalid");
      }
      await assertPhotoUsable(ctx.db, ctx.user.id, input.photoId);

      const updated = await ctx.db
        .update(cleanups)
        .set({
          status: "submitted",
          afterPhotoId: input.photoId,
          bagsCollected: input.bagsCollected,
          disposal: input.disposal,
          disposalSiteId: input.disposal === "site" ? input.disposalSiteId! : null,
          submittedAt: new Date(),
        })
        .where(and(eq(cleanups.id, cleanup.id), eq(cleanups.status, "active")))
        .returning({ id: cleanups.id });
      if (updated.length === 0) fail("CONFLICT", "wrong_status");

      // Participants may have confirmed while it was still active.
      const verified = await tryAutoVerify(ctx.db, cleanup.id);
      if (verified) notifyCleanupVerified(ctx, cleanup.id, ctx.user.id);
      else {
        notifyConfirmationNeeded(ctx, cleanup.id, ctx.user.id);
        notifyAdminsCleanupSubmitted(ctx, cleanup.id, ctx.user.id);
      }
      return { verified };
    }),

  /** Participant: "I was there", sent from near the site. */
  confirm: protectedProcedure
    .input(z.object({ id: z.string(), ...latLng }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (!["active", "submitted"].includes(cleanup.status)) {
        fail("BAD_REQUEST", "wrong_status");
      }
      if (
        cleanup.startedAt &&
        Date.now() > cleanup.startedAt.getTime() + LIMITS.confirmWindowMs
      ) {
        fail("BAD_REQUEST", "confirm_window_closed");
      }
      assertNear(cleanup, input, LIMITS.confirmRadiusM);

      const updated = await ctx.db
        .update(cleanupParticipants)
        .set({ confirmedAt: new Date(), confirmLat: input.lat, confirmLng: input.lng })
        .where(
          and(
            eq(cleanupParticipants.cleanupId, cleanup.id),
            eq(cleanupParticipants.userId, ctx.user.id),
          ),
        )
        .returning({ userId: cleanupParticipants.userId });
      if (updated.length === 0) fail("BAD_REQUEST", "not_joined");

      const verified =
        cleanup.status === "submitted" ? await tryAutoVerify(ctx.db, cleanup.id) : false;
      if (verified) notifyCleanupVerified(ctx, cleanup.id, ctx.user.id);
      return { verified };
    }),

  cancel: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId !== ctx.user.id) fail("FORBIDDEN", "organizer_only");
      const updated = await ctx.db
        .update(cleanups)
        .set({ status: "cancelled" })
        .where(
          and(eq(cleanups.id, cleanup.id), inArray(cleanups.status, ["planned", "active"])),
        )
        .returning({ id: cleanups.id });
      if (updated.length === 0) fail("BAD_REQUEST", "wrong_status");
      if (cleanup.reportId) {
        await ctx.db
          .update(reports)
          .set({ status: "open" })
          .where(and(eq(reports.id, cleanup.reportId), eq(reports.status, "planned")));
      }
      return { ok: true };
    }),

  adminVerify: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId === ctx.user.id) fail("FORBIDDEN", "admin_own_cleanup");
      if (cleanup.status !== "submitted") fail("CONFLICT", "review_changed");
      if (!cleanup.beforePhotoId || !cleanup.afterPhotoId || cleanup.beforePhotoId === cleanup.afterPhotoId) fail("BAD_REQUEST", "review_missing_evidence");
      const verified = await verifyCleanup(ctx.db, input.id, ctx.user.id);
      if (!verified) fail("CONFLICT", "review_changed");
      notifyCleanupVerified(ctx, input.id, ctx.user.id);
      return { verified };
    }),

  adminReject: adminProcedure
    .input(z.object({ id: z.string(), reason: z.string().trim().min(5).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const cleanup = await loadCleanup(ctx, input.id);
      if (cleanup.organizerId === ctx.user.id) fail("FORBIDDEN", "admin_own_cleanup");
      const updated = await ctx.db
        .update(cleanups)
        .set({ status: "rejected", reviewedBy: ctx.user.id, reviewedAt: new Date(), reviewReason: input.reason })
        .where(
          and(eq(cleanups.id, cleanup.id), eq(cleanups.status, "submitted")),
        )
        .returning({ id: cleanups.id });
      if (updated.length === 0) fail("CONFLICT", "review_changed");
      if (cleanup.reportId) {
        await ctx.db
          .update(reports)
          .set({ status: "open" })
          .where(and(eq(reports.id, cleanup.reportId), eq(reports.status, "planned")));
      }
      notifyCleanupRejected(ctx, cleanup.id, ctx.user.id);
      return { ok: true };
    }),
});

async function photoKeys(ctx: Context, ids: (string | null)[]) {
  const wanted = ids.filter((id): id is string => Boolean(id));
  if (wanted.length === 0) return new Map<string, string>();
  const rows = await ctx.db
    .select({ id: photos.id, key: photos.key })
    .from(photos)
    .where(inArray(photos.id, wanted));
  return new Map(rows.map((r) => [r.id, r.key]));
}
