import { communities, pointTransactions, users } from "@lakay/db";
import { and, countDistinct, desc, eq, gte, sum } from "drizzle-orm";
import { z } from "zod";
import { publicProcedure, router } from "../lib/trpc";

const period = z.enum(["week", "month", "all"]);

function since(p: z.infer<typeof period>): Date | null {
  const day = 24 * 60 * 60 * 1000;
  if (p === "week") return new Date(Date.now() - 7 * day);
  if (p === "month") return new Date(Date.now() - 30 * day);
  return null;
}

export const leaderboardRouter = router({
  /**
   * Communities ranked by points earned in the period. `perMember` is shown alongside
   * so a small, very active neighbourhood is visible next to a large one.
   */
  communities: publicProcedure
    .input(z.object({ period }))
    .query(async ({ ctx, input }) => {
      const from = since(input.period);
      const points = sum(pointTransactions.amount).mapWith(Number);
      const rows = await ctx.db
        .select({
          communityId: communities.id,
          name: communities.name,
          points,
          contributors: countDistinct(pointTransactions.userId),
        })
        .from(pointTransactions)
        .innerJoin(communities, eq(communities.id, pointTransactions.communityId))
        .where(from ? gte(pointTransactions.createdAt, from) : undefined)
        .groupBy(communities.id)
        .orderBy(desc(points))
        .limit(50);
      return rows.map((r) => ({
        ...r,
        perMember: r.contributors ? Math.round(r.points / r.contributors) : 0,
      }));
    }),

  people: publicProcedure
    .input(z.object({ period, communityId: z.string().optional() }))
    .query(({ ctx, input }) => {
      const from = since(input.period);
      const points = sum(pointTransactions.amount).mapWith(Number);
      return ctx.db
        .select({
          userId: users.id,
          name: users.name,
          communityName: communities.name,
          points,
        })
        .from(pointTransactions)
        .innerJoin(users, eq(users.id, pointTransactions.userId))
        .leftJoin(communities, eq(communities.id, users.communityId))
        .where(
          and(
            from ? gte(pointTransactions.createdAt, from) : undefined,
            input.communityId
              ? eq(pointTransactions.communityId, input.communityId)
              : undefined,
            eq(users.banned, false),
          ),
        )
        .groupBy(users.id)
        .orderBy(desc(points))
        .limit(50);
    }),
});
