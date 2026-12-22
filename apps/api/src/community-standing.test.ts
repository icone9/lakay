import { beforeEach, describe, expect, it } from "vitest";
import { cleanups, communityVotes, pointTransactions, reports, sites, users } from "@lakay/db";
import { eq } from "drizzle-orm";
import { weekOf } from "./services/community-standing";
import { testKit, type TestKit } from "./test-kit";

let k: TestKit;
beforeEach(async () => { k = await testKit(); });

async function resident(name: string, communityId: string) {
  const u = await k.makeUser(name);
  await k.db.update(users).set({ communityId }).where(eq(users.id, u.id));
  return { ...u, communityId };
}

let seq = 0;
async function report(userId: string, communityId: string, status: "open" | "planned" | "cleaned" | "rejected", severity: "small" | "medium" | "large" = "small") {
  const photoId = await k.makePhoto(userId);
  await k.db.insert(reports).values({ userId, communityId, photoId, lat: 18.5, lng: -72.3, category: "general", severity, status, clientId: `report-${++seq}` });
}

async function verifiedCleanup(organizerId: string, communityId: string, bags = 3) {
  await k.db.insert(cleanups).values({ organizerId, communityId, title: "Netwayaj", lat: 18.5, lng: -72.3, startsAt: new Date(), status: "verified", verifiedAt: new Date(), bagsCollected: bags });
}

describe("area ranking", () => {
  it("lets residents rate only their own area, once a week, and needs 3 voters to rank", async () => {
    const api = k.as(null).communities;
    const a = await resident("A", "delmas"), b = await resident("B", "delmas"), c = await resident("C", "delmas");
    await expect(k.as(null).communities.vote({ score: 4 })).rejects.toThrow();
    await expect(k.as(a).communities.vote({ score: 6 })).rejects.toThrow();

    await k.as(a).communities.vote({ score: 2 });
    await k.as(a).communities.vote({ score: 5 }); // changes this week's vote, does not add one
    await k.as(b).communities.vote({ score: 4 });
    expect(await api.ranking({ method: "vote", period: "week" })).toEqual({ items: [], notEnough: 1, waiting: ["delmas"] });

    await k.as(c).communities.vote({ score: 3 });
    const { items } = await api.ranking({ method: "vote", period: "week" });
    expect(items).toEqual([expect.objectContaining({ communityId: "delmas", value: 4, count: 3 })]);
    expect(await k.as(a).communities.myVote()).toMatchObject({ communityId: "delmas", votedFor: "delmas", score: 5 });

    // Moving to another area moves this week's vote; it never counts twice.
    await k.db.update(users).set({ communityId: "carrefour" }).where(eq(users.id, a.id));
    await k.as({ ...a, communityId: "carrefour" }).communities.vote({ score: 1 });
    expect(await k.db.select().from(communityVotes).where(eq(communityVotes.userId, a.id))).toHaveLength(1);
    expect(await api.ranking({ method: "vote", period: "week" })).toEqual({ items: [], notEnough: 2, waiting: expect.arrayContaining(["delmas", "carrefour"]) });

    // Changing area in the app removes this week's vote for the old one; keeping the area keeps it.
    const d = await resident("D", "petion-ville");
    await k.as(d).communities.vote({ score: 2 });
    await k.as(d).me.update({ communityId: "petion-ville" });
    expect(await k.db.select().from(communityVotes).where(eq(communityVotes.userId, d.id))).toHaveLength(1);
    await k.as(d).me.update({ communityId: "kenscoff" });
    expect(await k.db.select().from(communityVotes).where(eq(communityVotes.userId, d.id))).toHaveLength(0);

    // Last month's votes count for the month and all time, not for this week.
    await k.db.insert(communityVotes).values({ userId: a.id, week: weekOf("2026-01-05"), communityId: "delmas", score: 1 });
    expect((await api.ranking({ method: "vote", period: "all" })).items[0]).toMatchObject({ communityId: "delmas", count: 3 });
  });

  it("does not let a vote outside 1–5 into the database", async () => {
    const a = await resident("A", "delmas");
    await expect(k.db.insert(communityVotes).values({ userId: a.id, week: "2026-12-21", communityId: "delmas", score: 9 })).rejects.toThrow();
  });

  it("scores progress from cleaned reports, cleanups, open trash and sites, and skips areas with too little data", async () => {
    const a = await resident("A", "delmas");
    // Delmas: 4 reports, 3 cleaned, 1 large still open; 2 verified cleanups; 1 of 2 sites working.
    for (const s of ["cleaned", "cleaned", "cleaned"] as const) await report(a.id, "delmas", s);
    await report(a.id, "delmas", "open", "large");
    await report(a.id, "delmas", "rejected", "large"); // never counts
    await verifiedCleanup(a.id, "delmas");
    await verifiedCleanup(a.id, "delmas");
    const photoId = await k.makePhoto(a.id);
    await k.db.insert(sites).values([
      { createdBy: a.id, communityId: "delmas", kind: "bin", name: "Bak 1", photoId, lat: 18.5, lng: -72.3, stage: "active", condition: "ok" },
      { createdBy: a.id, communityId: "delmas", kind: "bin", name: "Bak 2", photoId, lat: 18.5, lng: -72.3, stage: "active", condition: "full" },
    ]);
    // Kafou: one report only, not enough to score.
    await report(a.id, "carrefour", "open");

    const { items, notEnough, waiting } = await k.as(null).communities.ranking({ method: "progress", period: "month" });
    // 40×3/4 + 25×2/3 + 20×(1−3/15) + 15×1/2 = 30 + 16.67 + 16 + 7.5 = 70.17
    expect(items).toEqual([expect.objectContaining({ communityId: "delmas", value: 70, count: 6 })]);
    expect(notEnough).toBe(1);
    expect(waiting).toEqual(["carrefour"]);

    const page = await k.as(null).communities.get({ id: "delmas" });
    expect(page.progress).toMatchObject({ score: 70, reported: 4, cleaned: 3, verifiedCleanups: 2, openReports: 1, activeSites: 2, workingSites: 1 });
    expect(page.ranks.progress).toEqual({ place: 1, of: 1 });
    expect(page.ranks.vote).toBeNull();
    expect(page.totals).toMatchObject({ cleanups: 2, bags: 6 });
    expect((await k.as(null).communities.sites({ id: "delmas" })).map((s) => s.name)).toEqual(["Bak 1", "Bak 2"]);
    await expect(k.as(null).communities.get({ id: "nowhere" })).rejects.toThrow("not_found");
  });

  it("ranks by points earned in the area during the period", async () => {
    const a = await resident("A", "delmas"), b = await resident("B", "carrefour");
    await k.db.insert(pointTransactions).values([
      { userId: a.id, communityId: "delmas", amount: 30, reason: "report", sourceId: "r1" },
      { userId: b.id, communityId: "carrefour", amount: 50, reason: "report", sourceId: "r2" },
      { userId: b.id, communityId: "carrefour", amount: 500, reason: "report", sourceId: "r3", createdAt: new Date(Date.now() - 60 * 86400000) },
    ] as never);
    const month = await k.as(null).communities.ranking({ method: "points", period: "month" });
    expect(month.items.map((i) => [i.communityId, i.value])).toEqual([["carrefour", 50], ["delmas", 30]]);
    const all = await k.as(null).communities.ranking({ method: "points", period: "all" });
    expect(all.items[0]).toMatchObject({ communityId: "carrefour", value: 550 });
  });
});
