import { manualPayouts, type Db, type FundHistoryEntry } from "@lakay/db";
import { eq, sql, type SQL } from "drizzle-orm";
import { fail } from "../lib/trpc";

export type Payout = typeof manualPayouts.$inferSelect;
export function fundScope(column: SQL, campaignId: string | null) {
  return campaignId === null ? sql`${column} IS NULL` : sql`${column}=${campaignId}`;
}
export function availableFunds(campaignId: string | null) {
  return sql`(COALESCE((SELECT SUM(amount_minor) FROM fund_contributions WHERE ${fundScope(sql`campaign_id`, campaignId)} AND status='recorded'),0)
    - COALESCE((SELECT SUM(amount_minor) FROM manual_payouts WHERE ${fundScope(sql`campaign_id`, campaignId)} AND status!='cancelled'),0))`;
}
export async function fundBalance(db: Db, campaignId: string | null) {
  const result=await db.get<{receivedMinor:number;reservedMinor:number;paidMinor:number;confirmedMinor:number;disputedMinor:number;availableMinor:number}>(sql`
    SELECT i.receivedMinor,o.reservedMinor,o.paidMinor,o.confirmedMinor,o.disputedMinor,
      i.receivedMinor-o.reservedMinor-o.paidMinor AS availableMinor FROM
    (SELECT COALESCE(SUM(amount_minor),0) AS receivedMinor FROM fund_contributions WHERE ${fundScope(sql`campaign_id`,campaignId)} AND status='recorded') i
    CROSS JOIN (SELECT
      COALESCE(SUM(CASE WHEN status='draft' THEN amount_minor ELSE 0 END),0) AS reservedMinor,
      COALESCE(SUM(CASE WHEN status IN ('sent','confirmed','disputed') THEN amount_minor ELSE 0 END),0) AS paidMinor,
      COALESCE(SUM(CASE WHEN status='confirmed' THEN amount_minor ELSE 0 END),0) AS confirmedMinor,
      COALESCE(SUM(CASE WHEN status='disputed' THEN amount_minor ELSE 0 END),0) AS disputedMinor
      FROM manual_payouts WHERE ${fundScope(sql`campaign_id`,campaignId)}) o`);
  return {currency:'HTG' as const,...result!};
}
export function remainingAllocation(claimId: string, recipientId: string) {
  return sql`(COALESCE((SELECT CAST(json_extract(a.value,'$.amountMinor') AS INTEGER) FROM campaign_claims c,
    json_each(c.approved_allocations) a WHERE c.id=${claimId} AND c.status='approved' AND json_extract(a.value,'$.userId')=${recipientId}),0)
    - COALESCE((SELECT SUM(amount_minor) FROM manual_payouts WHERE claim_id=${claimId} AND recipient_id=${recipientId} AND status!='cancelled'),0))`;
}
export function fundHistory(version: number, actorId: string, action: string, note = ''): FundHistoryEntry {
  return {version,actorId,action,note,at:Date.now()};
}
export async function loadPayout(db: Db,id: string) {
  const [row]=await db.select().from(manualPayouts).where(eq(manualPayouts.id,id));
  if(!row) fail('NOT_FOUND','not_found'); return row;
}
export function referenceKey(value: string) { return value.normalize('NFKC').toLowerCase().replace(/[\s-]+/g,''); }
export function isUniqueConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /UNIQUE constraint failed/i.test(error.message) || (error.cause !== undefined && isUniqueConflict(error.cause));
}
