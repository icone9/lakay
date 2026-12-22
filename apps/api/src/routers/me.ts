import {
  cleanupParticipants,
  cleanups,
  communities,
  communityVotes,
  pointTransactions,
  reports,
  users,
} from "@lakay/db";
import { levelFor } from "@lakay/db/rules";
import { haitiDate } from "@lakay/db/recurrence";
import { and, count, desc, eq, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import { fail, protectedProcedure, router } from "../lib/trpc";
import { weekOf } from "../services/community-standing";
import { balance } from "../services/points";

export const meRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const { db, user } = ctx;
    const [profile] = await db
      .select({
        id: users.id,
        name: users.name,
        phoneNumber: users.phoneNumber,
        role: users.role,
        communityId: users.communityId,
        communityName: communities.name,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(communities, eq(communities.id, users.communityId))
      .where(eq(users.id, user.id));
    if (!profile) fail("NOT_FOUND", "not_found");

    const [points, attended, organized, reported, cleaned] = await Promise.all([
      balance(db, user.id),
      db
        .select({ n: count() })
        .from(cleanupParticipants)
        .innerJoin(cleanups, eq(cleanups.id, cleanupParticipants.cleanupId))
        .where(
          and(
            eq(cleanupParticipants.userId, user.id),
            isNotNull(cleanupParticipants.confirmedAt),
            eq(cleanups.status, "verified"),
          ),
        ),
      db
        .select({ n: count() })
        .from(cleanups)
        .where(and(eq(cleanups.organizerId, user.id), eq(cleanups.status, "verified"))),
      db.select({ n: count() }).from(reports).where(eq(reports.userId, user.id)),
      db
        .select({ n: count() })
        .from(reports)
        .where(and(eq(reports.userId, user.id), eq(reports.status, "cleaned"))),
    ]);

    // An organizer is on site for their own cleanups even without a confirmation row.
    const cleanupsDone = (attended[0]?.n ?? 0) + (organized[0]?.n ?? 0);
    return {
      ...profile,
      needsOnboarding: !profile.name || !profile.communityId,
      points,
      level: levelFor(points),
      stats: {
        cleanups: cleanupsDone,
        organized: organized[0]?.n ?? 0,
        reports: reported[0]?.n ?? 0,
        reportsCleaned: cleaned[0]?.n ?? 0,
      },
    };
  }),

  update: protectedProcedure
    .input(
      z.object({
        name: z.string().trim().min(2).max(40).optional(),
        communityId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.communityId) {
        const [community] = await ctx.db
          .select({ id: communities.id })
          .from(communities)
          .where(eq(communities.id, input.communityId));
        if (!community) fail("BAD_REQUEST", "community_invalid");
        // Someone who moves no longer rates the area they left this week; past weeks stay,
        // they lived there then. They may vote for the new area.
        await ctx.db
          .delete(communityVotes)
          .where(and(eq(communityVotes.userId, ctx.user.id), eq(communityVotes.week, weekOf(haitiDate())), ne(communityVotes.communityId, input.communityId)));
      }
      await ctx.db
        .update(users)
        .set({
          ...(input.name ? { name: input.name } : {}),
          ...(input.communityId ? { communityId: input.communityId } : {}),
        })
        .where(eq(users.id, ctx.user.id));
      return { ok: true };
    }),

  history: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: pointTransactions.id,
        amount: pointTransactions.amount,
        reason: pointTransactions.reason,
        sourceId: pointTransactions.sourceId,
        createdAt: pointTransactions.createdAt,
      })
      .from(pointTransactions)
      .where(eq(pointTransactions.userId, ctx.user.id))
      .orderBy(desc(pointTransactions.createdAt))
      .limit(50),
  ),
});
