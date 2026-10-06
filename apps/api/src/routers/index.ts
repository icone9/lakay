import { router } from "../lib/trpc";
import { cleanupsRouter } from "./cleanups";
import { communitiesRouter } from "./communities";
import { impactRouter } from "./impact";
import { leaderboardRouter } from "./leaderboard";
import { meRouter } from "./me";
import { reportsRouter } from "./reports";

export const appRouter = router({
  me: meRouter,
  communities: communitiesRouter,
  reports: reportsRouter,
  cleanups: cleanupsRouter,
  leaderboard: leaderboardRouter,
  impact: impactRouter,
});

export type AppRouter = typeof appRouter;
