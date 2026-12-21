import { beforeEach, describe, expect, it } from "vitest";
import { collectionPlans, collectionProviders, users } from "@lakay/db";
import { eq } from "drizzle-orm";
import { testKit, type TestKit } from "./test-kit";
let k: TestKit;
beforeEach(async () => { k = await testKit(); });
const profile = (extra = {}) => ({ name: "Koleksyon Delmas", description: "Sèvis koleksyon fatra chak semèn.", contactPhone: "+50937000001", disposalPolicy: "Fatra yo ale nan yon depo otorize.", serviceAreas: [{ communityId: "delmas", details: "Delmas 33 rive Delmas 40" }], ...extra });
const content = (extra = {}) => ({ name: "Plan kay", description: "Koleksyon pou kay ak fanmi.", priceMinor: 150000, weekdays: [1, 4], windowStart: "08:00", windowEnd: "12:00", bagsPerPickup: 3, acceptedWaste: "Fatra kay", excludedWaste: "Fatra medikal ak pwodui danjere", terms: "Kontakte sèvis la pou anile oswa regle yon pasaj rate.", ...extra });
async function setup() {
  const owner = await k.makeUser("Owner"); const admin = await k.makeUser("Reviewer", "admin"); const stranger = await k.makeUser("Other");
  const api = k.as(owner); const a = k.as(admin); const guest = k.as(null);
  const p = await api.providers.create({ ...profile(), clientId: "provider-create-01" });
  const read = () => api.providers.get({ id: p.id, accountId: owner.id });
  return { owner, admin, stranger, api, a, guest, p, read };
}
async function approve(s: Awaited<ReturnType<typeof setup>>) {
  const d = await s.read(); await s.api.providers.submit({ id: s.p.id, version: d.private!.version });
  const current = await s.read(); await s.a.providers.review({ id: s.p.id, version: current.private!.version, action: "approve", note: "Contact et destination vérifiés." });
}
describe("collection providers and plans", () => {
  it("creates drafts idempotently, validates coverage, and isolates private account data", async () => {
    const s = await setup();
    expect(await s.api.providers.create({ ...profile({ name: "Do not overwrite" }), clientId: "provider-create-01" })).toEqual(s.p);
    expect((await s.read()).name).toBe("Koleksyon Delmas");
    expect((await s.guest.providers.list({})).items).toHaveLength(0);
    await expect(s.guest.providers.get({ id: s.p.id, accountId: null })).rejects.toThrow("not_found");
    await expect(k.as(s.stranger).providers.get({ id: s.p.id, accountId: s.stranger.id })).rejects.toThrow("not_found");
    await expect(s.api.providers.mine({ accountId: s.stranger.id })).rejects.toThrow("forbidden");
    await expect(s.api.providers.get({ id: s.p.id, accountId: null })).rejects.toThrow("forbidden");
    await expect(s.api.providers.create({ ...profile({ serviceAreas: [{ communityId: "fake", details: "Unknown area" }] }), clientId: "invalid-area-01" })).rejects.toThrow("provider_areas");
    await expect(s.api.providers.create({ ...profile({ serviceAreas: [profile().serviceAreas[0], profile().serviceAreas[0]] }), clientId: "duplicate-area-01" })).rejects.toThrow("provider_areas");
    await expect(s.guest.providers.create({ ...profile(), clientId: "guest-create-01" })).rejects.toThrow();
  });
  it("requires independent review, preserves correction history and rejects stale decisions", async () => {
    const s = await setup(); const u = await k.makeUser("Admin owner", "admin"); const own = k.as(u);
    const p = await own.providers.create({ ...profile(), clientId: "admin-owned-01" });
    await own.providers.submit({ id: p.id, version: 1 });
    await expect(own.providers.review({ id: p.id, version: 2, action: "approve", note: "I approve my own service" })).rejects.toThrow("provider_independent");
    await expect(s.api.providers.reviewQueue({ accountId: s.owner.id })).rejects.toThrow();
    await expect(s.a.providers.reviewQueue({ accountId: s.owner.id })).rejects.toThrow("forbidden");
    await s.api.providers.submit({ id: s.p.id, version: 1 });
    await s.a.providers.review({ id: s.p.id, version: 2, action: "reject", note: "Clarify the final waste destination." });
    await s.api.providers.update({ ...profile({ disposalPolicy: "Destination et procédure précisées." }), id: s.p.id, version: 3 });
    await s.api.providers.submit({ id: s.p.id, version: 4 });
    await expect(s.a.providers.review({ id: s.p.id, version: 2, action: "approve", note: "A stale review decision" })).rejects.toThrow("provider_changed");
    await s.a.providers.review({ id: s.p.id, version: 5, action: "approve", note: "Verified corrected information." });
    const d = await s.read(); expect(d.private!.history.map(h => h.action)).toEqual(["created", "submitted", "reject", "edited", "submitted", "approve"]);
    expect(d.private!.history[2]!.snapshot!.disposalPolicy).toBe(profile().disposalPolicy);
    expect((await s.guest.providers.list({ communityId: "delmas" })).items).toHaveLength(1);
    expect((await s.guest.providers.list({ communityId: "carrefour" })).items).toHaveLength(0);
  });
  it("publishes only after approval, hides private fields and drafts, and locks archived plans", async () => {
    const s = await setup(); const p = await s.api.providers.createPlan({ ...content(), providerId: s.p.id, clientId: "plan-create-001" });
    expect(await s.api.providers.createPlan({ ...content({ priceMinor: 1 }), providerId: s.p.id, clientId: "plan-create-001" })).toEqual(p);
    await expect(s.api.providers.planStatus({ id: p.id, version: 1, status: "published" })).rejects.toThrow("provider_approval_required");
    await approve(s); expect((await s.guest.providers.get({ id: s.p.id, accountId: null })).plans).toHaveLength(0);
    await s.api.providers.planStatus({ id: p.id, version: 1, status: "published" });
    const view = await s.guest.providers.get({ id: s.p.id, accountId: null });
    expect(view.plans[0]).toMatchObject({ priceMinor: 150000, currency: "HTG", billingPeriod: "monthly", weekdays: [1, 4] });
    expect(view.private).toBeNull(); for (const secret of ["+50937000001", "clientId", "history"]) expect(JSON.stringify(view)).not.toContain(secret);
    await expect(k.as(s.stranger).providers.updatePlan({ ...content(), id: p.id, version: 2 })).rejects.toThrow("provider_owner");
    await s.api.providers.updatePlan({ ...content({ priceMinor: 200000 }), id: p.id, version: 2 });
    expect((await s.guest.providers.get({ id: s.p.id, accountId: null })).plans).toHaveLength(0);
    await expect(s.api.providers.updatePlan({ ...content(), id: p.id, version: 2 })).rejects.toThrow("provider_changed");
    await s.api.providers.planStatus({ id: p.id, version: 3, status: "archived" });
    await expect(s.api.providers.planStatus({ id: p.id, version: 4, status: "published" })).rejects.toThrow("provider_changed");
  });
  it("hides plans on profile edits or suspension and requires independent reapproval", async () => {
    const s = await setup(); await approve(s);
    const plan = await s.api.providers.createPlan({ ...content(), providerId: s.p.id, clientId: "hidden-plan-01" });
    await s.api.providers.planStatus({ id: plan.id, version: 1, status: "published" });
    await s.api.providers.update({ ...profile({ serviceAreas: [{ communityId: "carrefour", details: "Zòn mache a sèlman" }] }), id: s.p.id, version: 3 });
    expect((await s.guest.providers.list({})).items).toHaveLength(0);
    await expect(s.guest.providers.get({ id: s.p.id, accountId: null })).rejects.toThrow("not_found");
    await approve(s); const d = await s.read();
    await s.a.providers.review({ id: s.p.id, version: d.private!.version, action: "suspend", note: "Missed collections need investigation." });
    expect((await s.guest.providers.list({})).items).toHaveLength(0);
    await expect(s.api.providers.update({ ...profile(), id: s.p.id, version: d.private!.version + 1 })).rejects.toThrow("provider_suspended");
    await expect(s.api.providers.createPlan({ ...content(), providerId: s.p.id, clientId: "suspended-plan-01" })).rejects.toThrow("provider_suspended");
    await s.a.providers.review({ id: s.p.id, version: d.private!.version + 1, action: "reopen", note: "Ready for a new independent review." });
    expect((await s.read()).private!.status).toBe("submitted"); expect((await s.guest.providers.list({})).items).toHaveLength(0);
  });
  it("serializes edits against review without overwriting a competing decision", async () => {
    const s = await setup(); await s.api.providers.submit({ id: s.p.id, version: 1 });
    const results = await Promise.allSettled([s.api.providers.update({ ...profile({ name: "Changed business" }), id: s.p.id, version: 2 }), s.a.providers.review({ id: s.p.id, version: 2, action: "approve", note: "Verified the submitted profile." })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const d = await s.read(); expect(d.private!.version).toBe(3); expect(d.private!.history).toHaveLength(3);
    if (d.private!.status === "draft") expect((await s.guest.providers.list({})).items).toHaveLength(0); else expect(d.name).toBe(profile().name);
  });
  it("validates plan amounts and schedules, and blocks banned provider owners", async () => {
    const s = await setup();
    for (const values of [{ priceMinor: 1.5 }, { priceMinor: 0 }, { weekdays: [1, 1] }, { weekdays: [] }, { weekdays: [7] }, { windowStart: "12:00", windowEnd: "08:00" }, { windowStart: "25:00" }, { bagsPerPickup: 0 }, { terms: "" }]) await expect(s.api.providers.createPlan({ ...content(values), providerId: s.p.id, clientId: "invalid-plan-01" })).rejects.toThrow();
    await approve(s); await k.db.update(users).set({ banned: true }).where(eq(users.id, s.owner.id));
    expect((await s.guest.providers.list({})).items).toHaveLength(0);
    await expect(s.guest.providers.get({ id: s.p.id, accountId: null })).rejects.toThrow("not_found");
    await expect(k.as({ ...s.owner, banned: true }).providers.createPlan({ ...content(), providerId: s.p.id, clientId: "banned-plan-01" })).rejects.toThrow();
    const d = await s.a.providers.get({ id: s.p.id, accountId: s.admin.id });
    await s.a.providers.review({ id: s.p.id, version: d.private!.version, action: "suspend", note: "Owner suspended during review." });
    expect((await k.db.select().from(collectionProviders))[0]!.status).toBe("suspended"); expect(await k.db.select().from(collectionPlans)).toHaveLength(0);
  });
  it("paginates tied rows without leaking drafts and enforces business/plan creation limits", async () => {
    const s = await setup();
    const fixtures = Array.from({ length: 21 }, (_, i) => k.db.insert(collectionProviders).values({
      id: `page-provider-${String(i).padStart(2, '0')}`, ownerId: s.owner.id, clientId: `page-client-${i}`,
      ...profile(), status: "approved" as const,
    }));
    await k.db.batch(fixtures as [typeof fixtures[number], ...typeof fixtures[number][]]);
    const first = await s.guest.providers.list({ communityId: "delmas" });
    expect(first.items).toHaveLength(20); expect(first.nextCursor).not.toBeNull();
    const second = await s.guest.providers.list({ communityId: "delmas", cursor: first.nextCursor! });
    expect(second.items).toHaveLength(1); expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map(p => p.id)).size).toBe(21);
    await expect(s.api.providers.create({ ...profile(), clientId: "over-business-limit" })).rejects.toThrow("provider_limit");
    const records = Array.from({ length: 50 }, (_, i) => k.db.insert(collectionPlans).values({ id: `quota-plan-${i}`, providerId: s.p.id, clientId: `quota-client-${i}`, ...content() }));
    await k.db.batch(records as [typeof records[number], ...typeof records[number][]]);
    await expect(s.api.providers.createPlan({ ...content(), providerId: s.p.id, clientId: "over-plan-limit" })).rejects.toThrow("provider_plan_limit");
    expect(await s.api.providers.createPlan({ ...content(), providerId: s.p.id, clientId: "quota-client-0" })).toEqual({ id: "quota-plan-0" });
  });

  it("keeps suspension available when profile history reaches its editing limit", async () => {
    const s = await setup(); await approve(s); const p = (await s.read()).private!;
    const history = Array.from({ length: 195 }, (_, i) => ({ ...p.history[0]!, version: i + 1 }));
    await k.db.update(collectionProviders).set({ history, version: 195 }).where(eq(collectionProviders.id, s.p.id));
    await expect(s.api.providers.update({ ...profile(), id: s.p.id, version: 195 })).rejects.toThrow("provider_history_limit");
    await s.a.providers.review({ id: s.p.id, version: 195, action: "suspend", note: "Service must remain removable from the directory." });
    expect((await s.read()).private!.status).toBe("suspended");
    expect((await s.guest.providers.list({})).items).toHaveLength(0);
  });

});

describe("provider notifications", () => {
  it("asks admins to review a submitted company and tells the owner the decision", async () => {
    const s = await setup(); await approve(s); await k.settle();
    const review = k.sent.filter((n) => n.kind === "admin_review_provider");
    expect(review.map((n) => n.recipients)).toEqual([[s.admin.id]]);
    expect(k.sent.filter((n) => n.kind === "provider_reviewed")).toMatchObject([{ recipients: [s.owner.id], title: "Konpayi ou apwouve!", path: `/providers/${s.p.id}` }]);
  });
});
