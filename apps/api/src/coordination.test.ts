import { cleanupHelpOffers, cleanups, pointTransactions } from "@lakay/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { testKit, type TestKit } from "./test-kit";

let kit: TestKit;
const SITE = { lat: 18.5446, lng: -72.3029 };
beforeEach(async () => { kit = await testKit(); });

async function setup() {
  const organizer = await kit.makeUser("organizer");
  const helper = await kit.makeUser("helper");
  const other = await kit.makeUser("other");
  const startsAt = Date.now();
  const { id } = await kit.as(organizer).cleanups.create({ title: "Netwaye ansanm", ...SITE, startsAt });
  const get = (user: typeof organizer | null) => kit.as(user).coordination.get({ cleanupId: id, accountId: user?.id ?? null });
  const plan = { cleanupId: id, version: 0, status: "scheduled" as const, collectorName: "Ekip katye a", pickupAt: startsAt + 7_200_000, meetingPoint: "Devan mache a", destination: "Pwen kamyon Delmas" };
  return { organizer, helper, other, startsAt, id, get, plan };
}

describe("cleanup help", () => {
  it("accepts an offer without joining and keeps notes private", async () => {
    const { organizer, helper, other, id, get } = await setup();
    await expect(kit.as(helper).coordination.saveOffer({ cleanupId: id, kind: "bags", note: "Mwen gen sak", version: 99 })).rejects.toThrow("coordination_changed");
    const offer = await kit.as(helper).coordination.saveOffer({ cleanupId: id, kind: "bags", note: "Mwen ka pote 20 sak", version: 0 });
    expect((await get(helper)).offers[0]?.note).toBe("Mwen ka pote 20 sak");
    expect((await get(organizer)).offers[0]?.note).toBe("Mwen ka pote 20 sak");
    expect((await get(other)).offers).toEqual([]);
    expect((await get(null)).offers).toEqual([]);
    expect((await kit.as(helper).cleanups.get({ id })).viewer.joined).toBe(false);
    await kit.as(organizer).coordination.reviewOffer({ offerId: offer.id, version: 1, decision: "accepted" });
    const publicOffers = (await get(null)).offers;
    expect(publicOffers).toMatchObject([{ name: "helper", kind: "bags", status: "accepted", note: null }]);
    expect((await get(other)).offers[0]?.note).toBeNull();
    expect(await kit.db.select().from(pointTransactions)).toHaveLength(0);
  });

  it("treats an organizer's own contribution as confirmed", async () => {
    const { organizer, id, get } = await setup();
    await kit.as(organizer).coordination.saveOffer({ cleanupId: id, version: 0, kind: "tools", note: "M ap pote de pèl" });
    expect((await get(null)).offers).toMatchObject([{ kind: "tools", status: "accepted", note: null }]);
    await kit.as(organizer).coordination.saveOffer({ cleanupId: id, version: 1, kind: "tools", note: "M ap pote twa pèl" });
    expect((await get(organizer)).offers).toMatchObject([{ status: "accepted", version: 2 }]);
  });

  it("requires the organizer for decisions and the author for withdrawals", async () => {
    const { helper, other, organizer, id } = await setup();
    const { id: offerId } = await kit.as(helper).coordination.saveOffer({ cleanupId: id, kind: "tools", note: "Mwen gen de pèl", version: 0 });
    await expect(kit.as(other).coordination.reviewOffer({ offerId, version: 1, decision: "accepted" })).rejects.toThrow("organizer_only");
    await expect(kit.as(organizer).coordination.withdrawOffer({ offerId, version: 1 })).rejects.toThrow("forbidden");
    await kit.as(helper).coordination.withdrawOffer({ offerId, version: 1 });
    await expect(kit.as(organizer).coordination.reviewOffer({ offerId, version: 1, decision: "accepted" })).rejects.toThrow("coordination_changed");
  });

  it("deduplicates offers and requires fresh acceptance after an edit", async () => {
    const { helper, organizer, id, get } = await setup();
    const input = { cleanupId: id, kind: "gloves" as const, note: "Mwen ka pote 10 pè gan", version: 0 };
    const { id: offerId } = await kit.as(helper).coordination.saveOffer(input);
    await expect(kit.as(helper).coordination.saveOffer(input)).rejects.toThrow("coordination_changed");
    await kit.as(organizer).coordination.reviewOffer({ offerId, version: 1, decision: "accepted" });
    await kit.as(helper).coordination.saveOffer({ ...input, version: 2, note: "Se sèlman 5 pè gan mwen genyen" });
    expect((await get(helper)).offers).toMatchObject([{ status: "offered", version: 3 }]);
    await expect(kit.as(organizer).coordination.reviewOffer({ offerId, version: 2, decision: "accepted" })).rejects.toThrow("coordination_changed");
    expect(await kit.db.select().from(cleanupHelpOffers)).toHaveLength(1);
    expect((await get(null)).offers).toHaveLength(0);
  });

  it("allows an author to offer again after an organizer declines", async () => {
    const { helper, organizer, id, get } = await setup();
    const input = { cleanupId: id, kind: "time" as const, note: "Mwen ka ede pandan de zèdtan", version: 0 };
    const { id: offerId } = await kit.as(helper).coordination.saveOffer(input);
    await kit.as(organizer).coordination.reviewOffer({ offerId, version: 1, decision: "declined" });
    await kit.as(helper).coordination.saveOffer({ ...input, version: 2 });
    expect((await get(helper)).offers).toMatchObject([{ status: "offered", version: 3 }]);
  });

  it("requires authentication, rejects banned users, and prevents account cache confusion", async () => {
    const { helper, id } = await setup();
    const input = { cleanupId: id, kind: "bags" as const, note: "Mwen gen 10 sak", version: 0 };
    await expect(kit.as(null).coordination.saveOffer(input)).rejects.toThrow("Sign in required");
    await expect(kit.as({ ...helper, banned: true }).coordination.saveOffer(input)).rejects.toThrow("Account suspended");
    await expect(kit.as(helper).coordination.get({ cleanupId: id, accountId: null })).rejects.toThrow("forbidden");
    await expect(kit.as(null).coordination.get({ cleanupId: id, accountId: helper.id })).rejects.toThrow("forbidden");
  });
});

describe("pickup coordination", () => {
  it("requires a complete plan, a valid time, and the organizer", async () => {
    const { helper, organizer, plan } = await setup();
    await expect(kit.as(organizer).coordination.savePickup({ ...plan, version: 99 })).rejects.toThrow("coordination_changed");
    await expect(kit.as(helper).coordination.savePickup(plan)).rejects.toThrow("organizer_only");
    await expect(kit.as(organizer).coordination.savePickup({ ...plan, destination: "" })).rejects.toThrow("pickup_details_required");
    await expect(kit.as(organizer).coordination.savePickup({ ...plan, pickupAt: 0 })).rejects.toThrow("pickup_before_cleanup");
  });

  it("guards concurrent plans, clears cancelled arrangements, and records collection without points", async () => {
    const { organizer, other, id, get, plan } = await setup();
    expect((await get(null)).pickup).toBeNull();
    await kit.as(organizer).coordination.savePickup(plan);
    await expect(kit.as(organizer).coordination.savePickup(plan)).rejects.toThrow("coordination_changed");
    await kit.as(organizer).coordination.savePickup({ cleanupId: id, version: 1, status: "needed" });
    expect((await get(null)).pickup).toMatchObject({ status: "needed", collectorName: null, pickupAt: null, meetingPoint: null, destination: null });
    await kit.as(organizer).coordination.savePickup({ ...plan, version: 2 });
    await expect(kit.as(organizer).coordination.collectPickup({ cleanupId: id, version: 3 })).rejects.toThrow("pickup_not_started");
    await kit.as(organizer).cleanups.start({ id, photoId: await kit.makePhoto(organizer.id), ...SITE });
    await expect(kit.as(other).coordination.collectPickup({ cleanupId: id, version: 3 })).rejects.toThrow("organizer_only");
    await kit.as(organizer).coordination.collectPickup({ cleanupId: id, version: 3 });
    expect((await get(null)).pickup).toMatchObject({ status: "collected", version: 4 });
    expect((await get(null)).pickup?.collectedAt).toBeInstanceOf(Date);
    await expect(kit.as(organizer).coordination.savePickup({ ...plan, version: 4 })).rejects.toThrow("coordination_changed");
    await expect(kit.as(organizer).coordination.collectPickup({ cleanupId: id, version: 3 })).rejects.toThrow("coordination_changed");
    expect(await kit.db.select().from(pointTransactions)).toHaveLength(0);
    expect((await kit.as(organizer).cleanups.get({ id })).status).toBe("active");
  });

  it("permits transport help after verification when bags are waiting", async () => {
    const { organizer, helper, id, get, plan } = await setup();
    await kit.db.update(cleanups).set({ status: "verified", disposal: "waiting" }).where(eq(cleanups.id, id));
    expect((await get(null)).helpKinds).toEqual(["transport"]);
    await expect(kit.as(helper).coordination.saveOffer({ cleanupId: id, version: 0, kind: "bags", note: "Mwen gen sak" })).rejects.toThrow("cleanup_closed");
    await kit.as(helper).coordination.saveOffer({ cleanupId: id, version: 0, kind: "transport", note: "Mwen ka vin ak yon kamyonèt" });
    await kit.as(organizer).coordination.savePickup(plan);
    await kit.as(organizer).coordination.collectPickup({ cleanupId: id, version: 1 });
    expect((await get(null)).helpKinds).toEqual([]);
  });

  it("keeps old completed disposal and cancelled cleanups from appearing to need pickup", async () => {
    const { organizer, helper, id, get, plan } = await setup();
    await kit.db.update(cleanups).set({ status: "verified", disposal: "truck" }).where(eq(cleanups.id, id));
    expect((await get(null)).pickupRelevant).toBe(false);
    await expect(kit.as(organizer).coordination.savePickup(plan)).rejects.toThrow("cleanup_closed");
    await kit.db.update(cleanups).set({ status: "cancelled" }).where(eq(cleanups.id, id));
    await expect(kit.as(organizer).coordination.savePickup(plan)).rejects.toThrow("cleanup_closed");
    await expect(kit.as(helper).coordination.saveOffer({ cleanupId: id, version: 0, kind: "transport", note: "Mwen gen yon kamyonèt" })).rejects.toThrow("cleanup_closed");
  });
});

describe("help offer notifications", () => {
  it("tells the organizer about an offer and the helper about the decision, never the organizer's own", async () => {
    const { organizer, helper, id } = await setup();
    const offer = await kit.as(helper).coordination.saveOffer({ cleanupId: id, kind: "bags", note: "Mwen ka pote 20 sak", version: 0 });
    await kit.as(organizer).coordination.reviewOffer({ offerId: offer.id, version: 1, decision: "declined" });
    await kit.as(organizer).coordination.saveOffer({ cleanupId: id, version: 0, kind: "tools", note: "M ap pote de pèl" });
    await kit.settle();
    expect(kit.sent.filter((n) => n.kind === "offer_new")).toMatchObject([{ recipients: [organizer.id], path: `/cleanup/${id}` }]);
    expect(kit.sent.filter((n) => n.kind === "offer_reviewed")).toMatchObject([{ recipients: [helper.id], title: "Òganizatè a pa bezwen èd sa a" }]);
    expect(JSON.stringify(kit.sent)).not.toContain("20 sak");
  });
});
