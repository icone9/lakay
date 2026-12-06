import { cleanupCampaigns, cleanups, teamMembers } from "@lakay/db";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { testKit, type TestKit } from "./test-kit";
let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });
const content = () => ({ title: "Sipò pou Delmas", description: "Achte sak epi peye ekip la pou travay verifye.", completionCriteria: "Netwaye devan mache a ak foto anvan/apre epi retire sak yo.", budget: [
  { category: "expense" as const, label: "Sak ak transpò", amountMinor: 125050, recipient: "Founisè prive" },
  { category: "compensation" as const, label: "Travay ekip la", amountMinor: 200000, recipient: "Reprezantan prive" },
] });
async function setup(adminOwner = false) {
  const owner = await kit.makeUser("owner", adminOwner ? "admin" : "user"); const reviewer = await kit.makeUser("reviewer", "admin");
  const outsider = await kit.makeUser("outsider");
  const team = await kit.as(owner).teams.create({ name: "Ekip Delmas", communityId: "delmas", clientId: "campaign-team" });
  const [cleanup] = await kit.db.insert(cleanups).values({ organizerId: owner.id, teamId: team.id, title: "Netwaye mache a", lat: 18.54, lng: -72.3, startsAt: new Date(Date.now() + 7 * 86400000) }).returning();
  const campaign = await kit.as(owner).campaigns.create({ ...content(), cleanupId: cleanup!.id });
  const detail = () => kit.as(owner).campaigns.get(campaign);
  return { owner, reviewer, outsider, team, cleanup: cleanup!, campaign, detail };
}
describe("cleanup campaign budgets and review", () => {
  it("keeps drafts private, totals integer amounts, retries creation without replacing budgets", async () => {
    const { owner, outsider, team, cleanup, campaign, detail } = await setup();
    expect(await kit.as(owner).campaigns.create({ ...content(), title: "Retry content", cleanupId: cleanup.id })).toEqual(campaign);
    expect(await kit.db.select().from(cleanupCampaigns)).toHaveLength(1);
    const c = await detail(); expect(c.title).toBe(content().title); expect(c.expenseMinor).toBe(125050); expect(c.compensationMinor).toBe(200000); expect(c.paymentsEnabled).toBe(false);
    await expect(kit.as(null).campaigns.get(campaign)).rejects.toThrow("not_found");
    await expect(kit.as(outsider).campaigns.get(campaign)).rejects.toThrow("not_found");
    expect((await kit.as(null).campaigns.list({ teamId: team.id })).items).toEqual([]);
    expect((await kit.as(owner).campaigns.managed({ teamId: team.id, accountId: owner.id })).items).toHaveLength(1);
    await expect(kit.as(outsider).campaigns.managed({ teamId: team.id, accountId: outsider.id })).rejects.toThrow("team_organizer_only");
    await expect(kit.as(null).campaigns.create({ ...content(), cleanupId: cleanup.id })).rejects.toThrow("Sign in required");
    await expect(kit.as(outsider).campaigns.create({ ...content(), cleanupId: cleanup.id })).rejects.toThrow("team_organizer_only");
  });
  it("submits, requests correction, preserves historical budgets, resubmits and approves without enabling payments", async () => {
    const { owner, reviewer, team, cleanup, campaign, detail } = await setup();
    expect(await kit.as(null).campaigns.approvedForCleanup({ cleanupId: cleanup.id })).toBeNull();
    await kit.as(owner).campaigns.submit({ ...campaign, version: 1 });
    expect((await kit.as(reviewer).campaigns.reviewQueue({})).items).toHaveLength(1);
    await kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: "rejected", note: "Presize transpò a." });
    await kit.as(owner).campaigns.update({ ...content(), ...campaign, version: 3, budget: [{ ...content().budget[0]!, amountMinor: 50000 }] });
    expect((await detail()).status).toBe("draft");
    await kit.as(owner).campaigns.submit({ ...campaign, version: 4 });
    await kit.as(reviewer).campaigns.review({ ...campaign, version: 5, decision: "approved", note: "Bidjè a rezonab." });
    const c = await detail(); expect(c.status).toBe("approved"); expect(c.expenseMinor).toBe(50000); expect(c.compensationMinor).toBe(0);
    expect(c.history.map(h => h.action)).toEqual(["created", "submitted", "rejected", "edited", "submitted", "approved"]);
    expect(c.history[0]?.snapshot?.budget[0]?.amountMinor).toBe(125050);
    expect(c.history[3]?.snapshot?.budget[0]?.amountMinor).toBe(50000);
    expect(await kit.as(null).campaigns.approvedForCleanup({ cleanupId: cleanup.id })).toEqual(campaign);
    const publicView = await kit.as(null).campaigns.get(campaign);
    expect(publicView.history).toEqual([]); expect(publicView.budget[0]?.recipient).toBeNull(); expect(JSON.stringify(publicView)).not.toContain("Founisè prive");
    expect(publicView.paymentsEnabled).toBe(false); expect(publicView.canManage).toBe(false); expect(publicView.canReview).toBe(false);
    expect((await kit.as(null).campaigns.list({ teamId: team.id })).items).toHaveLength(1);
    expect((await kit.as(reviewer).campaigns.reviewQueue({})).items).toHaveLength(0);
    await expect(kit.as(owner).campaigns.update({ ...content(), ...campaign, version: 6 })).rejects.toThrow("campaign_locked");
    await kit.as(owner).campaigns.withdraw({ ...campaign, version: 6, note: "Aktivite a ranvwaye." });
    await expect(kit.as(null).campaigns.get(campaign)).rejects.toThrow("not_found");
    expect(await kit.as(null).campaigns.approvedForCleanup({ cleanupId: cleanup.id })).toBeNull();
    expect((await detail()).history.at(-1)?.action).toBe("withdrawn");
    await expect(kit.as(owner).campaigns.submit({ ...campaign, version: 7 })).rejects.toThrow("campaign_changed");
  });
  it("blocks self review, team-member review, participant review and non-admin review", async () => {
    const { owner, reviewer, outsider, team, cleanup, campaign } = await setup(true);
    await kit.as(owner).campaigns.submit({ ...campaign, version: 1 });
    await expect(kit.as(owner).campaigns.review({ ...campaign, version: 2, decision: "approved", note: "Self approval" })).rejects.toThrow("campaign_own_review");
    await expect(kit.as(outsider).campaigns.reviewQueue({})).rejects.toThrow("Admin only");
    await kit.as(reviewer).teams.join(team);
    expect((await kit.as(reviewer).campaigns.get(campaign)).canReview).toBe(false);
    await expect(kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: "rejected", note: "Team approval" })).rejects.toThrow("campaign_own_review");
    await kit.as(reviewer).teams.leave(team);
    await kit.as(reviewer).cleanups.join({ id: cleanup.id });
    await expect(kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: "approved", note: "Participant" })).rejects.toThrow("campaign_own_review");
  });
  it("rejects racing decisions and stale edits without losing the audit trail", async () => {
    const { owner, reviewer, campaign, detail } = await setup();
    await kit.as(owner).campaigns.submit({ ...campaign, version: 1 });
    await expect(kit.as(owner).campaigns.update({ ...content(), ...campaign, version: 2 })).rejects.toThrow("campaign_locked");
    const result = await Promise.allSettled(["approved", "rejected"].map(decision => kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: decision as "approved" | "rejected", note: "Reviewed budget" })));
    expect(result.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((await detail()).history).toHaveLength(3);
    await expect(kit.as(owner).campaigns.withdraw({ ...campaign, version: 1, note: "A stale action" })).rejects.toThrow("campaign_changed");
    expect((await detail()).version).toBe(3);
  });
  it("enforces cleanup eligibility and current team authority, while allowing rejection after cancellation", async () => {
    const { owner, reviewer, team, cleanup, campaign } = await setup();
    await kit.db.update(cleanups).set({ status: "cancelled" }).where(eq(cleanups.id, cleanup.id));
    await expect(kit.as(owner).campaigns.submit({ ...campaign, version: 1 })).rejects.toThrow("campaign_changed");
    await kit.db.update(cleanups).set({ status: "planned" }).where(eq(cleanups.id, cleanup.id));
    await kit.as(owner).campaigns.submit({ ...campaign, version: 1 });
    await kit.db.update(cleanups).set({ status: "cancelled" }).where(eq(cleanups.id, cleanup.id));
    await expect(kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: "approved", note: "Cannot approve" })).rejects.toThrow("campaign_changed");
    await kit.as(reviewer).campaigns.review({ ...campaign, version: 2, decision: "rejected", note: "Cleanup cancelled" });
    await kit.db.update(teamMembers).set({ status: "removed" }).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, owner.id)));
    await expect(kit.as(owner).campaigns.update({ ...content(), ...campaign, version: 3 })).rejects.toThrow("team_organizer_only");
    await expect(kit.as(owner).campaigns.withdraw({ ...campaign, version: 3, note: "No longer organizer" })).rejects.toThrow("team_organizer_only");
  });
  it("rejects invalid amounts, oversized budgets and campaigns on unlinked or past cleanups", async () => {
    const { owner, cleanup } = await setup();
    const create = (budget: ReturnType<typeof content>["budget"]) => kit.as(owner).campaigns.create({ ...content(), cleanupId: cleanup.id, budget });
    for (const amountMinor of [0, -1, 1.5, 100_000_001]) await expect(create([{ ...content().budget[0]!, amountMinor }])).rejects.toThrow();
    await expect(create(content().budget.map(i => ({ ...i, amountMinor: 60_000_000 })))).rejects.toThrow("campaign_budget_limit");
    await expect(create([])).rejects.toThrow();
    await kit.db.update(cleanups).set({ teamId: null }).where(eq(cleanups.id, cleanup.id));
    await expect(create(content().budget)).rejects.toThrow("campaign_team_cleanup");
    const [past] = await kit.db.insert(cleanups).values({ organizerId: owner.id, teamId: (await kit.db.select().from(cleanupCampaigns))[0]!.teamId, title: "Past", lat: 18.54, lng: -72.3, startsAt: new Date(Date.now() - 1000) }).returning();
    await expect(kit.as(owner).campaigns.create({ ...content(), cleanupId: past!.id })).rejects.toThrow("campaign_planned_only");
  });
  it("caps edit cycles without preventing a final withdrawal", async () => {
    const { owner, campaign } = await setup();
    await kit.db.update(cleanupCampaigns).set({ history: Array.from({ length: 195 }, (_, n) => ({ version: n + 1, action: "edited" as const, actorId: owner.id, at: Date.now(), note: "" })) }).where(eq(cleanupCampaigns.id, campaign.id));
    await expect(kit.as(owner).campaigns.submit({ ...campaign, version: 1 })).rejects.toThrow("campaign_history_limit");
    await kit.as(owner).campaigns.withdraw({ ...campaign, version: 1, note: "Retire kanpay la." });
    expect((await kit.as(owner).campaigns.get(campaign)).status).toBe("withdrawn");
  });
});
