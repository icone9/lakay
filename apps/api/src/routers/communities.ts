import { communities } from "@lakay/db";
import { asc } from "drizzle-orm";
import { publicProcedure, router } from "../lib/trpc";

export const communitiesRouter = router({
  list: publicProcedure.query(({ ctx }) =>
    ctx.db.select().from(communities).orderBy(asc(communities.name)),
  ),
});
