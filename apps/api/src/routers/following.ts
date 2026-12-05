import { placeFollows, placeUpdates, reports } from "@lakay/db";
import { and, count, countDistinct, desc, eq, gt, lt, max, sql } from "drizzle-orm";
import { z } from "zod";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { latestPlaceReport, resolvePlace } from "../services/places";

const accountInput = z.object({ accountId: z.string() });
const reportInput = { reportId: z.string().min(1).max(64) };
const latestSeq = sql<number>`COALESCE((SELECT MAX(seq) FROM place_updates WHERE place_id = ${placeFollows.placeId}), 0)`;
const unread = sql<number>`(SELECT COUNT(*) FROM place_updates WHERE place_id = ${placeFollows.placeId} AND seq > ${placeFollows.lastSeenSeq})`;
const latestReportId = sql<string>`COALESCE((SELECT report_id FROM place_updates WHERE place_id = ${placeFollows.placeId} AND kind IN ('reported', 'dumping_returned') ORDER BY seq DESC LIMIT 1), ${reports.id})`;

export const followingRouter = router({
  get: publicProcedure.input(z.object({ ...reportInput, accountId: z.string().nullable(), cursor: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const viewer = await ctx.getUser();
      if ((viewer?.id ?? null) !== input.accountId) fail("FORBIDDEN", "forbidden");
      const { placeId } = await resolvePlace(ctx.db, input.reportId);
      const current = await latestPlaceReport(ctx.db, placeId);
      const [follow] = viewer ? await ctx.db.select().from(placeFollows)
        .where(and(eq(placeFollows.placeId, placeId), eq(placeFollows.userId, viewer.id))) : [];
      const rows = await ctx.db.select({
        seq: placeUpdates.seq, kind: placeUpdates.kind, reportId: placeUpdates.reportId,
        cleanupId: placeUpdates.cleanupId, cleanupTitle: placeUpdates.cleanupTitle, createdAt: placeUpdates.createdAt,
      }).from(placeUpdates).where(and(eq(placeUpdates.placeId, placeId), input.cursor ? lt(placeUpdates.seq, input.cursor) : undefined))
        .orderBy(desc(placeUpdates.seq)).limit(21);
      const [totals] = await ctx.db.select({ latest: max(placeUpdates.seq), unread: sql<number>`COALESCE(SUM(CASE WHEN ${placeUpdates.seq} > ${follow?.lastSeenSeq ?? Number.MAX_SAFE_INTEGER} THEN 1 ELSE 0 END), 0)` })
        .from(placeUpdates).where(eq(placeUpdates.placeId, placeId));
      const items = rows.slice(0, 20);
      return {
        placeId, following: Boolean(follow), unreadCount: Number(totals?.unread ?? 0), latestSeq: totals?.latest ?? 0,
        current: { id: current.id, status: current.status },
        items: items.map((item) => ({ ...item, unread: Boolean(follow && item.seq > follow.lastSeenSeq) })),
        nextCursor: rows.length > 20 ? items.at(-1)!.seq : null,
      };
    }),

  set: protectedProcedure.input(z.object({ ...reportInput, following: z.boolean() })).mutation(async ({ ctx, input }) => {
    const { report, placeId } = await resolvePlace(ctx.db, input.reportId);
    if (!input.following) {
      await ctx.db.delete(placeFollows).where(and(eq(placeFollows.placeId, placeId), eq(placeFollows.userId, ctx.user.id)));
      return { following: false };
    }
    if (report.status === "rejected") fail("BAD_REQUEST", "follow_unavailable");
    // One atomic statement: retries preserve unread state, concurrent follows respect the cap.
    await ctx.db.run(sql`INSERT INTO place_follows (place_id, user_id, last_seen_seq)
      SELECT ${placeId}, ${ctx.user.id}, COALESCE((SELECT MAX(seq) FROM place_updates WHERE place_id = ${placeId}), 0)
      WHERE (SELECT COUNT(*) FROM place_follows WHERE user_id = ${ctx.user.id}) < 100
      ON CONFLICT(place_id, user_id) DO NOTHING`);
    const [saved] = await ctx.db.select({ placeId: placeFollows.placeId }).from(placeFollows)
      .where(and(eq(placeFollows.placeId, placeId), eq(placeFollows.userId, ctx.user.id)));
    if (!saved) fail("TOO_MANY_REQUESTS", "follow_limit");
    return { following: true };
  }),

  markRead: protectedProcedure.input(z.object({ ...reportInput, throughSeq: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }))
    .mutation(async ({ ctx, input }) => {
      const { placeId } = await resolvePlace(ctx.db, input.reportId);
      const [row] = await ctx.db.select({ seq: max(placeUpdates.seq) }).from(placeUpdates).where(eq(placeUpdates.placeId, placeId));
      const through = Math.min(input.throughSeq, row?.seq ?? 0);
      await ctx.db.update(placeFollows).set({ lastSeenSeq: sql`MAX(${placeFollows.lastSeenSeq}, ${through})` })
        .where(and(eq(placeFollows.placeId, placeId), eq(placeFollows.userId, ctx.user.id)));
      return { ok: true };
    }),

  summary: protectedProcedure.input(accountInput).query(async ({ ctx, input }) => {
    if (input.accountId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    const [row] = await ctx.db.select({ places: countDistinct(placeFollows.placeId), unread: count(placeUpdates.seq) })
      .from(placeFollows).leftJoin(placeUpdates, and(eq(placeUpdates.placeId, placeFollows.placeId), gt(placeUpdates.seq, placeFollows.lastSeenSeq)))
      .where(eq(placeFollows.userId, ctx.user.id));
    return { places: row?.places ?? 0, unread: row?.unread ?? 0 };
  }),

  mine: protectedProcedure.input(accountInput).query(async ({ ctx, input }) => {
    if (input.accountId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    return ctx.db.select({
      placeId: placeFollows.placeId, reportId: latestReportId, category: sql<typeof reports.$inferSelect.category>`(SELECT current.category FROM reports AS current WHERE current.id = ${latestReportId})`,
      lat: reports.lat, lng: reports.lng, latestSeq, unreadCount: unread,
      status: sql<"open" | "planned" | "cleaned" | "rejected">`(SELECT current.status FROM reports AS current WHERE current.id = ${latestReportId})`,
      latestKind: sql<typeof placeUpdates.$inferSelect.kind>`(SELECT kind FROM place_updates WHERE place_id = ${placeFollows.placeId} ORDER BY seq DESC LIMIT 1)`,
      updatedAt: sql<number>`(SELECT created_at FROM place_updates WHERE place_id = ${placeFollows.placeId} ORDER BY seq DESC LIMIT 1)`,
    }).from(placeFollows).innerJoin(reports, eq(reports.id, placeFollows.placeId))
      .where(eq(placeFollows.userId, ctx.user.id)).orderBy(desc(latestSeq), placeFollows.placeId).limit(100);
  }),
});
