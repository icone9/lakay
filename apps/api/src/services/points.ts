import {
  pointTransactions,
  type Db,
} from "@lakay/db";
import { haitiDayStart, POINTS, type PointReason } from "@lakay/db/rules";
import { and, count, eq, gte, sum } from "drizzle-orm";

/**
 * Pays `POINTS[reason]` to a user for one source (a cleanup, a report…).
 *
 * Idempotent: the ledger's unique (user, reason, source) index turns a second award
 * for the same thing into a no-op, so a retried verification can never double-pay.
 * Returns whether anything was actually paid.
 */
export async function award(
  db: Db,
  args: {
    userId: string;
    communityId: string | null;
    reason: PointReason;
    sourceId: string;
  },
): Promise<boolean> {
  const rows = await db
    .insert(pointTransactions)
    .values({
      userId: args.userId,
      communityId: args.communityId,
      amount: POINTS[args.reason],
      reason: args.reason,
      sourceId: args.sourceId,
    })
    .onConflictDoNothing()
    .returning({ id: pointTransactions.id });
  return rows.length > 0;
}

/** How many times `reason` has been paid to the user since Haiti midnight. */
export async function countToday(
  db: Db,
  userId: string,
  reason: PointReason,
  now = new Date(),
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pointTransactions)
    .where(
      and(
        eq(pointTransactions.userId, userId),
        eq(pointTransactions.reason, reason),
        gte(pointTransactions.createdAt, new Date(haitiDayStart(now))),
      ),
    );
  return row?.n ?? 0;
}

export async function balance(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sum(pointTransactions.amount) })
    .from(pointTransactions)
    .where(eq(pointTransactions.userId, userId));
  return Number(row?.total ?? 0);
}
