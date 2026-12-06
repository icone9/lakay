import { campaignClaims, cleanupCampaigns, type ClaimAllocation, type ClaimHistoryEntry, type Db } from "@lakay/db";
import { eq, sql, type SQL } from "drizzle-orm";
import { fail } from "../lib/trpc";
import type { SessionUser } from "../lib/context";

export type Claim = typeof campaignClaims.$inferSelect;
export type Campaign = typeof cleanupCampaigns.$inferSelect;
export function claimOrganizerGuard(teamId: string | SQL, userId: string) {
  return sql`EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id=t.id WHERE t.id=${teamId}
    AND m.user_id=${userId} AND m.status='active' AND (t.owner_id=${userId} OR m.role='organizer'))`;
}
export function claimReadGuard(user: SessionUser) {
  return sql`(${user.role}='admin' OR campaign_claims.created_by=${user.id}
    OR EXISTS (SELECT 1 FROM json_each(campaign_claims.allocations) a WHERE json_extract(a.value,'$.userId')=${user.id})
    OR EXISTS (SELECT 1 FROM cleanup_campaigns c WHERE c.id=campaign_claims.campaign_id AND ${claimOrganizerGuard(sql`c.team_id`, user.id)}))`;
}
export async function loadClaim(db: Db, id: string) {
  const [claim] = await db.select().from(campaignClaims).where(eq(campaignClaims.id, id));
  if (!claim) fail("NOT_FOUND", "not_found");
  const [campaign] = await db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, claim.campaignId));
  if (!campaign) fail("NOT_FOUND", "not_found");
  return { claim, campaign };
}
export async function canReadClaim(db: Db, claim: Claim, user: SessionUser) {
  if (user.banned) return false;
  return Boolean(await db.get(sql`SELECT id FROM campaign_claims WHERE id=${claim.id} AND ${claimReadGuard(user)}`));
}
export function claimHistory(version: number, actorId: string, action: ClaimHistoryEntry["action"], note = "", snapshot?: { allocations: ClaimAllocation[]; description: string }): ClaimHistoryEntry {
  return { version, actorId, action, note, at: Date.now(), ...snapshot };
}
export function verifiedClaimGuard(c: Campaign) {
  return sql`EXISTS (SELECT 1 FROM cleanup_campaigns p JOIN cleanups e ON e.id=p.cleanup_id WHERE p.id=${c.id}
    AND p.status='approved' AND e.status='verified' AND e.before_photo_id IS NOT NULL AND e.after_photo_id IS NOT NULL
    AND e.before_photo_id != e.after_photo_id AND e.disposal IS NOT NULL)`;
}
export function recipientsGuard(c: Campaign, allocations: ClaimAllocation[], compensation: boolean) {
  const parts = allocations.map(a => sql`EXISTS (SELECT 1 FROM users u WHERE u.id=${a.userId} AND COALESCE(u.banned,0)=0 AND
    ${compensation && a.kind === 'individual'
      ? sql`(EXISTS (SELECT 1 FROM cleanups e WHERE e.id=${c.cleanupId} AND e.organizer_id=u.id)
        OR EXISTS (SELECT 1 FROM cleanup_participants p WHERE p.cleanup_id=${c.cleanupId} AND p.user_id=u.id AND p.confirmed_at IS NOT NULL))`
      : sql`(EXISTS (SELECT 1 FROM team_members m WHERE m.team_id=${c.teamId} AND m.user_id=u.id AND m.status='active')
        OR (${a.kind === 'individual'} AND (EXISTS (SELECT 1 FROM cleanups e WHERE e.id=${c.cleanupId} AND e.organizer_id=u.id)
          OR EXISTS (SELECT 1 FROM cleanup_participants p WHERE p.cleanup_id=${c.cleanupId} AND p.user_id=u.id AND p.confirmed_at IS NOT NULL))))`})`);
  return sql.join(parts, sql` AND `);
}
export function claimIndependentGuard(claim: Claim, c: Campaign, userId: string) {
  return sql`${claim.createdBy} != ${userId} AND ${c.createdBy} != ${userId}
    AND NOT EXISTS (SELECT 1 FROM teams WHERE id=${c.teamId} AND owner_id=${userId})
    AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id=${c.teamId} AND user_id=${userId} AND status='active')
    AND NOT EXISTS (SELECT 1 FROM cleanups WHERE id=${c.cleanupId} AND organizer_id=${userId})
    AND NOT EXISTS (SELECT 1 FROM cleanup_participants WHERE cleanup_id=${c.cleanupId} AND user_id=${userId})
    AND NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(claim.allocations)}) a WHERE json_extract(a.value,'$.userId')=${userId})
    AND NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(claim.history)}) h, json_each(h.value,'$.allocations') a WHERE json_extract(a.value,'$.userId')=${userId})
    AND NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(claim.history)}) h WHERE json_extract(h.value,'$.actorId')=${userId} AND json_extract(h.value,'$.action') IN ('created','edited','submitted','receipt_added'))`;
}
export async function updateClaim(db: Db, claim: Claim, version: number, userId: string, action: ClaimHistoryEntry["action"],
  values: Partial<typeof campaignClaims.$inferInsert>, guard: SQL, note = "") {
  if (claim.version !== version) fail("CONFLICT", "claim_changed");
  const snapshot = action === 'edited' ? { allocations: values.allocations ?? claim.allocations, description: values.description ?? claim.description } : undefined;
  const history = [...claim.history, claimHistory(version + 1, userId, action, note, snapshot)];
  if ((action === 'edited' || action === 'submitted') && (history.length > 190 || new TextEncoder().encode(JSON.stringify(history)).length > 400_000)) fail("TOO_MANY_REQUESTS", "claim_history_limit");
  const result = await db.update(campaignClaims).set({ ...values, history, version: version + 1, updatedAt: new Date() })
    .where(sql`${campaignClaims.id}=${claim.id} AND ${campaignClaims.version}=${version} AND ${guard}`).returning({ id: campaignClaims.id });
  if (!result.length) fail("CONFLICT", "claim_changed");
  return { id: claim.id };
}
