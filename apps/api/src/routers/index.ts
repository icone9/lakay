import { companyBillingRouter } from "./company-billing";
import { householdsRouter } from "./households";
import { providersRouter } from "./providers";
import { fundsRouter } from "./funds";
import { claimsRouter } from "./claims";
import { campaignsRouter } from "./campaigns";
import { router } from "../lib/trpc";
import { schedulesRouter } from "./schedules";
import { teamsRouter } from "./teams";
import { followingRouter } from "./following";
import { coordinationRouter } from "./coordination";
import { cleanupsRouter } from "./cleanups";
import { communitiesRouter } from "./communities";
import { impactRouter } from "./impact";
import { leaderboardRouter } from "./leaderboard";
import { meRouter } from "./me";
import { notificationsRouter } from "./notifications";
import { paymentsRouter } from "./payments";
import { reportsRouter } from "./reports";
import { sitesRouter } from "./sites";

export const appRouter = router({
  companyBilling: companyBillingRouter,
  households: householdsRouter,
  providers: providersRouter,
  me: meRouter,
  notifications: notificationsRouter,
  payments: paymentsRouter,
  communities: communitiesRouter,
  reports: reportsRouter,
  cleanups: cleanupsRouter,
  coordination: coordinationRouter,
  following: followingRouter,
  teams: teamsRouter,
  schedules: schedulesRouter,
  campaigns: campaignsRouter,
  claims: claimsRouter,
  funds: fundsRouter,
  leaderboard: leaderboardRouter,
  impact: impactRouter,
  sites: sitesRouter,
});

export type AppRouter = typeof appRouter;
