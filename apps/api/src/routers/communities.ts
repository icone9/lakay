import { cleanups, collectionProviders, communities, communityVotes, sites, teams, users } from "@lakay/db";
import { haitiDate } from "@lakay/db/recurrence";
import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { METHODS, PERIODS, ranking, standingOf, weekOf } from "../services/community-standing";
import { visible } from "./providers";

const id = z.string().regex(/^[\w-]{1,64}$/);

export const communitiesRouter = router({
  list: publicProcedure.query(({ ctx }) =>
    ctx.db.select().from(communities).orderBy(asc(communities.name)),
  ),

  /** Areas ranked by points, residents' votes or progress. Public: the website shows it too. */
  ranking: publicProcedure
    .input(z.object({ method: z.enum(METHODS), period: z.enum(PERIODS) }))
    .query(({ ctx, input }) => ranking(ctx.db, input.method, input.period)),

  /** One area's page: its numbers and what is there. Lists come from the directory queries. */
  get: publicProcedure.input(z.object({ id })).query(async ({ ctx, input }) => {
    const [area] = await ctx.db.select().from(communities).where(eq(communities.id, input.id));
    if (!area) fail("NOT_FOUND", "not_found");
    const [standing, [done], [teamCount], [providerCount]] = await Promise.all([
      standingOf(ctx.db, area.id),
      ctx.db.select({ cleanups: count(), bags: sql<number>`COALESCE(SUM(${cleanups.bagsCollected}), 0)`.mapWith(Number) })
        .from(cleanups).where(and(eq(cleanups.communityId, area.id), eq(cleanups.status, "verified"))),
      ctx.db.select({ n: count() }).from(teams).where(eq(teams.communityId, area.id)),
      ctx.db.select({ n: count() }).from(collectionProviders).where(and(visible,
        sql`EXISTS (SELECT 1 FROM json_each(${collectionProviders.serviceAreas}) a WHERE json_extract(a.value,'$.communityId') = ${area.id})`)),
    ]);
    return {
      id: area.id, name: area.name, official: area.official, department: area.department, lat: area.lat, lng: area.lng,
      ...standing,
      totals: { cleanups: done?.cleanups ?? 0, bags: done?.bags ?? 0, teams: teamCount?.n ?? 0, providers: providerCount?.n ?? 0 },
    };
  }),

  /** Trash sites in the area that are not removed, working ones first. */
  sites: publicProcedure.input(z.object({ id })).query(({ ctx, input }) =>
    ctx.db.select({ id: sites.id, kind: sites.kind, name: sites.name, stage: sites.stage, condition: sites.condition, verifiedAt: sites.verifiedAt, lastCheckedAt: sites.lastCheckedAt })
      .from(sites).where(and(eq(sites.communityId, input.id), ne(sites.stage, "removed")))
      .orderBy(sql`${sites.stage} = 'active' DESC`, sql`${sites.condition} = 'ok' DESC`, asc(sites.name)).limit(40),
  ),

  /** The viewer's vote this week, for the area they live in. */
  myVote: protectedProcedure.query(async ({ ctx }) => {
    const week = weekOf(haitiDate());
    const [me] = await ctx.db.select({ communityId: users.communityId }).from(users).where(eq(users.id, ctx.user.id));
    const [vote] = await ctx.db.select({ communityId: communityVotes.communityId, score: communityVotes.score })
      .from(communityVotes).where(and(eq(communityVotes.userId, ctx.user.id), eq(communityVotes.week, week)));
    return { week, communityId: me?.communityId ?? null, votedFor: vote?.communityId ?? null, score: vote?.score ?? null };
  }),

  /**
   * Rate how clean your own area is this week. One vote per person per week; voting again
   * the same week changes it. Moving to another area mid-week moves the vote with you.
   */
  vote: protectedProcedure.input(z.object({ score: z.number().int().min(1).max(5) })).mutation(async ({ ctx, input }) => {
    const [me] = await ctx.db.select({ communityId: users.communityId }).from(users).where(eq(users.id, ctx.user.id));
    if (!me?.communityId) fail("BAD_REQUEST", "vote_no_area");
    const week = weekOf(haitiDate());
    await ctx.db.insert(communityVotes).values({ userId: ctx.user.id, week, communityId: me.communityId, score: input.score })
      .onConflictDoUpdate({ target: [communityVotes.userId, communityVotes.week], set: { communityId: me.communityId, score: input.score, updatedAt: new Date() } });
    return { week, communityId: me.communityId, score: input.score };
  }),
});
