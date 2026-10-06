import { DEPARTMENTS } from "@lakay/db/communities";
import {
  cleanupParticipants,
  cleanups,
  communities,
  photos,
  reports,
  users,
} from "@lakay/db";
import { and, count, countDistinct, desc, eq, inArray, isNotNull, lt, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import { publicProcedure, router } from "../lib/trpc";

const department = z.enum(DEPARTMENTS).optional();
const PAGE = 12;

/**
 * Everything the community has achieved, verified cleanups only. Public on purpose:
 * this is what someone deciding whether to join (or to sponsor) looks at.
 */
export const impactRouter = router({
  summary: publicProcedure.input(z.object({ department })).query(async ({ ctx, input }) => {
    const inDepartment = input.department ? eq(communities.department, input.department) : undefined;

    const [totals] = await ctx.db
      .select({
        cleanups: count(cleanups.id),
        bags: sum(cleanups.bagsCollected).mapWith(Number),
        communes: countDistinct(cleanups.communityId),
      })
      .from(cleanups)
      .leftJoin(communities, eq(communities.id, cleanups.communityId))
      .where(and(eq(cleanups.status, "verified"), inDepartment));

    // Everyone who was there: confirmed participants plus each organizer.
    const [people] = await ctx.db
      .select({ n: countDistinct(cleanupParticipants.userId) })
      .from(cleanupParticipants)
      .innerJoin(cleanups, eq(cleanups.id, cleanupParticipants.cleanupId))
      .leftJoin(communities, eq(communities.id, cleanups.communityId))
      .where(
        and(
          eq(cleanups.status, "verified"),
          or(isNotNull(cleanupParticipants.confirmedAt), eq(cleanupParticipants.userId, cleanups.organizerId)),
          inDepartment,
        ),
      );

    const [spots] = await ctx.db
      .select({ n: count(reports.id) })
      .from(reports)
      .leftJoin(communities, eq(communities.id, reports.communityId))
      .where(and(eq(reports.status, "cleaned"), inDepartment));

    return {
      cleanups: totals?.cleanups ?? 0,
      bags: totals?.bags ?? 0,
      communes: totals?.communes ?? 0,
      people: people?.n ?? 0,
      hotspotsCleaned: spots?.n ?? 0,
    };
  }),

  /** Verified cleanups, newest first. Cursor = the last item's `verifiedAt` + id. */
  gallery: publicProcedure
    .input(
      z.object({
        department,
        cursor: z.object({ verifiedAt: z.number(), id: z.string() }).nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const after = input.cursor
        ? or(
            lt(cleanups.verifiedAt, new Date(input.cursor.verifiedAt)),
            and(eq(cleanups.verifiedAt, new Date(input.cursor.verifiedAt)), lt(cleanups.id, input.cursor.id)),
          )
        : undefined;

      const rows = await ctx.db
        .select({
          id: cleanups.id,
          title: cleanups.title,
          verifiedAt: cleanups.verifiedAt,
          bagsCollected: cleanups.bagsCollected,
          communityId: cleanups.communityId,
          communityName: communities.name,
          department: communities.department,
          organizerId: cleanups.organizerId,
          organizerName: users.name,
          beforeKey: photos.key,
          afterPhotoId: cleanups.afterPhotoId,
          people: sql<number>`(
            select count(*) from ${cleanupParticipants}
            where ${cleanupParticipants.cleanupId} = ${cleanups.id}
              and (${cleanupParticipants.confirmedAt} is not null or ${cleanupParticipants.userId} = ${cleanups.organizerId})
          )`.mapWith(Number),
        })
        .from(cleanups)
        .innerJoin(photos, eq(photos.id, cleanups.beforePhotoId))
        .innerJoin(users, eq(users.id, cleanups.organizerId))
        .leftJoin(communities, eq(communities.id, cleanups.communityId))
        .where(
          and(
            eq(cleanups.status, "verified"),
            input.department ? eq(communities.department, input.department) : undefined,
            after,
          ),
        )
        .orderBy(desc(cleanups.verifiedAt), desc(cleanups.id))
        .limit(PAGE + 1);

      const page = rows.slice(0, PAGE);
      const afterIds = page.map((r) => r.afterPhotoId).filter((id): id is string => Boolean(id));
      const afterKeys = afterIds.length
        ? new Map(
            (
              await ctx.db.select({ id: photos.id, key: photos.key }).from(photos).where(inArray(photos.id, afterIds))
            ).map((p) => [p.id, p.key]),
          )
        : new Map<string, string>();

      const last = page[page.length - 1];
      return {
        items: page.map(({ beforeKey, afterPhotoId, ...r }) => ({
          ...r,
          beforeUrl: mediaUrl(ctx.config, beforeKey),
          afterUrl: afterPhotoId && afterKeys.get(afterPhotoId) ? mediaUrl(ctx.config, afterKeys.get(afterPhotoId)!) : null,
        })),
        nextCursor:
          rows.length > PAGE && last?.verifiedAt ? { verifiedAt: last.verifiedAt.getTime(), id: last.id } : null,
      };
    }),
});
