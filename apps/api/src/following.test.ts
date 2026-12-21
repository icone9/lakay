import { cleanupPickups, photos, placeFollows, placeUpdates, pointTransactions, reports } from "@lakay/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { balance } from "./services/points";
import { testKit, type TestKit } from "./test-kit";

const SITE = { lat: 18.5446, lng: -72.3029 };
let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });

async function setup() {
  const org = await kit.makeUser("organizer");
  const neighbor = await kit.makeUser("neighbor");
  const admin = await kit.makeUser("admin", "admin");
  const result = await kit.as(org).reports.create({ ...SITE, clientId: "first-report", photoId: await kit.makePhoto(org.id), category: "plastic", severity: "large" });
  const id = result.id!;
  const get = (user: typeof org | null, reportId = id, cursor?: number) => kit.as(user).following.get({ reportId, accountId: user?.id ?? null, cursor });
  const summary = (user = neighbor) => kit.as(user).following.summary({ accountId: user.id });
  async function createCleanup() {
    return (await kit.as(org).cleanups.create({ ...SITE, reportId: id, title: "Netwaye kote a", startsAt: Date.now() })).id;
  }
  async function verify() {
    const cleanupId = await createCleanup();
    await kit.as(org).cleanups.start({ id: cleanupId, photoId: await kit.makePhoto(org.id), ...SITE });
    await kit.as(org).cleanups.submit({ id: cleanupId, photoId: await kit.makePhoto(org.id), bagsCollected: 8, disposal: "waiting", ...SITE });
    await kit.as(admin).cleanups.adminVerify({ id: cleanupId });
    return cleanupId;
  }
  async function freshPhoto(user = neighbor, at = SITE) {
    const photoId = await kit.makePhoto(user.id);
    await kit.db.update(photos).set(at).where(eq(photos.id, photoId));
    return photoId;
  }
  return { org, neighbor, admin, id, get, summary, createCleanup, verify, freshPhoto };
}

describe("place following and milestones", () => {
  it("follows idempotently, preserves unread events on retry, and scopes private follow state", async () => {
    const { org, neighbor, id, get, summary, createCleanup } = await setup();
    expect((await get(null)).following).toBe(false);
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    expect(await summary()).toEqual({ places: 1, unread: 0 });
    await createCleanup();
    expect(await summary()).toEqual({ places: 1, unread: 1 });
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    expect(await summary()).toEqual({ places: 1, unread: 1 });
    expect((await get(org)).following).toBe(false);
    expect((await get(null)).unreadCount).toBe(0);
    await expect(kit.as(org).following.summary({ accountId: neighbor.id })).rejects.toThrow("forbidden");
    await expect(kit.as(null).following.get({ reportId: id, accountId: neighbor.id })).rejects.toThrow("forbidden");
    await expect(kit.as(null).following.set({ reportId: id, following: true })).rejects.toThrow("Sign in required");
    await expect(kit.as({ ...neighbor, banned: true }).following.set({ reportId: id, following: true })).rejects.toThrow("Account suspended");
  });

  it("records cleanup and collection progress without leaking contribution details", async () => {
    const { org, neighbor, admin, id, get, summary, createCleanup } = await setup();
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    const cleanupId = await createCleanup();
    await kit.as(neighbor).coordination.saveOffer({ cleanupId, kind: "bags", note: "Private test details for the organizer", version: 0 });
    await kit.as(org).coordination.savePickup({ cleanupId, version: 0, status: "scheduled", collectorName: "Ekip katye a", pickupAt: Date.now() + 7_200_000, meetingPoint: "Mache a", destination: "Depo a" });
    await kit.as(org).cleanups.start({ id: cleanupId, photoId: await kit.makePhoto(org.id), ...SITE });
    await kit.as(org).cleanups.submit({ id: cleanupId, photoId: await kit.makePhoto(org.id), bagsCollected: 8, disposal: "waiting", ...SITE });
    await kit.as(admin).cleanups.adminVerify({ id: cleanupId });
    await kit.as(org).coordination.collectPickup({ cleanupId, version: 1 });
    const timeline = await get(neighbor);
    expect(timeline.items.map((item) => item.kind)).toEqual(["pickup_collected", "cleanup_verified", "cleanup_started", "pickup_scheduled", "cleanup_planned", "reported"]);
    expect(await summary()).toEqual({ places: 1, unread: 5 });
    expect(JSON.stringify((await get(null)).items)).not.toContain("Private test details");
    const before = timeline.latestSeq;
    await expect(kit.as(admin).cleanups.adminVerify({ id: cleanupId })).rejects.toThrow("review_changed");
    expect((await get(neighbor)).latestSeq).toBe(before);
  });

  it("acknowledges only the displayed watermark, independently for each account", async () => {
    const { org, neighbor, id, get, summary, createCleanup } = await setup();
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    await kit.as(org).following.set({ reportId: id, following: true });
    const before = (await get(neighbor)).latestSeq;
    await createCleanup();
    await kit.as(neighbor).following.markRead({ reportId: id, throughSeq: before });
    expect((await summary()).unread).toBe(1);
    await kit.as(neighbor).following.markRead({ reportId: id, throughSeq: Number.MAX_SAFE_INTEGER });
    expect((await summary()).unread).toBe(0);
    expect((await summary(org)).unread).toBe(1);
    await kit.as(neighbor).following.markRead({ reportId: id, throughSeq: 0 });
    expect((await summary()).unread).toBe(0);
    const cleanup = (await kit.as(org).cleanups.upcoming({}))[0]!;
    await kit.as(org).cleanups.cancel({ id: cleanup.id });
    expect((await summary()).unread).toBe(1);
    expect((await get(neighbor)).items[0]?.kind).toBe("cleanup_cancelled");
  });

  it("paginates by monotonic sequence when updates have identical timestamps", async () => {
    const { org, neighbor, id, get, createCleanup } = await setup();
    const cleanupId = await createCleanup();
    await kit.as(org).coordination.savePickup({ cleanupId, version: 0, status: "scheduled", collectorName: "Ekip", pickupAt: Date.now() + 7_200_000, meetingPoint: "Mache", destination: "Depo" });
    const updates = Array.from({ length: 25 }, (_, i) => kit.db.update(cleanupPickups)
      .set({ note: `Plan ${i}`, version: i + 2, updatedAt: new Date(1_800_000_000_000) }).where(eq(cleanupPickups.cleanupId, cleanupId)));
    await kit.db.batch([updates[0]!, ...updates.slice(1)]);
    const first = await get(neighbor);
    const second = await get(neighbor, id, first.nextCursor!);
    expect(first.items).toHaveLength(20);
    const combined = [...first.items, ...second.items];
    expect(new Set(combined.map((item) => item.seq)).size).toBe(28);
    expect(second.nextCursor).toBeNull();
  });

  it("enforces the follow cap and permits existing retries and unfollowing", async () => {
    const { org, neighbor, id, summary } = await setup();
    const photoId = await kit.makePhoto(org.id);
    const rows = Array.from({ length: 100 }, (_, i) => ({ id: `follow-cap-${i}`, userId: org.id, clientId: `cap-client-${i}`, photoId, ...SITE, category: "general" as const, severity: "small" as const }));
    await kit.db.batch([kit.db.insert(reports).values(rows[0]!), ...rows.slice(1).map((row) => kit.db.insert(reports).values(row))]);
    await kit.db.batch([kit.db.insert(placeFollows).values({ placeId: rows[0]!.id, userId: neighbor.id }), ...rows.slice(1).map((row) => kit.db.insert(placeFollows).values({ placeId: row.id, userId: neighbor.id }))]);
    await expect(kit.as(neighbor).following.set({ reportId: id, following: true })).rejects.toThrow("follow_limit");
    await kit.as(neighbor).following.set({ reportId: rows[0]!.id, following: true });
    expect((await summary()).places).toBe(100);
    await kit.as(neighbor).following.set({ reportId: rows[0]!.id, following: false });
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    expect((await kit.as(neighbor).following.mine({ accountId: neighbor.id }))).toHaveLength(100);
  });
});

describe("dumping returns", () => {
  it("links a new report to the same place and preserves history, followers, and prior points", async () => {
    const { org, neighbor, id, get, summary, verify, freshPhoto } = await setup();
    await verify();
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    const previousBalance = await balance(kit.db, org.id);
    const ledger = await kit.db.select().from(pointTransactions);
    const input = { ...SITE, clientId: "return-report-1", photoId: await freshPhoto(), previousReportId: id, category: "general" as const, severity: "large" as const };
    const next = await kit.as(neighbor).reports.create(input);
    expect(next.id).toBeTruthy();
    expect(await kit.as(neighbor).reports.create(input)).toEqual(next);
    expect(await balance(kit.db, org.id)).toBe(previousBalance);
    expect(await kit.db.select().from(pointTransactions)).toEqual(ledger);
    expect((await kit.as(org).reports.get({ id })).status).toBe("cleaned");
    expect(await kit.as(neighbor).reports.get({ id: next.id! })).toMatchObject({ status: "open", placeId: id, previousReportId: id });
    const pins = await kit.as(null).reports.inBounds({ minLat: SITE.lat - 0.001, maxLat: SITE.lat + 0.001, minLng: SITE.lng - 0.001, maxLng: SITE.lng + 0.001 });
    expect(pins.map((pin) => pin.id)).toEqual([next.id]);
    const data = await get(neighbor, next.id!);
    expect(data.following).toBe(true);
    expect(data.current.id).toBe(next.id);
    expect(data.items[0]?.kind).toBe("dumping_returned");
    expect(await summary()).toEqual({ places: 1, unread: 1 });
    const mine = await kit.as(neighbor).following.mine({ accountId: neighbor.id });
    expect(mine[0]).toMatchObject({ placeId: id, reportId: next.id, category: "general", status: "open", unreadCount: 1 });
    await kit.as(neighbor).following.set({ reportId: next.id!, following: false });
    expect(await summary()).toEqual({ places: 0, unread: 0 });
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    expect((await summary()).unread).toBe(0);
  });

  it("requires fresh, unused evidence with a nearby recorded photo location", async () => {
    const { org, neighbor, id, verify, freshPhoto } = await setup();
    await verify();
    const input = { ...SITE, previousReportId: id, clientId: "return-evidence", category: "general" as const, severity: "small" as const };
    await expect(kit.as(neighbor).reports.create({ ...input, photoId: await freshPhoto(), lat: SITE.lat + 0.01 })).rejects.toThrow("return_too_far");
    await expect(kit.as(neighbor).reports.create({ ...input, photoId: await freshPhoto(org) })).rejects.toThrow("photo_invalid");
    await expect(kit.as(neighbor).reports.create({ ...input, photoId: await freshPhoto(neighbor, { ...SITE, lat: SITE.lat + 0.01 }) })).rejects.toThrow("return_photo_location");
    const old = await freshPhoto();
    await kit.db.update(photos).set({ createdAt: new Date(Date.now() - 172_800_000) }).where(eq(photos.id, old));
    await expect(kit.as(neighbor).reports.create({ ...input, photoId: old })).rejects.toThrow("return_photo_old");
    const original = (await kit.as(org).reports.get({ id })).photoId;
    await expect(kit.as(org).reports.create({ ...input, photoId: original })).rejects.toThrow("photo_reused");
  });

  it("deduplicates concurrent recurrence reports and automatically links ordinary reports at cleaned spots", async () => {
    const { org, neighbor, id, get, verify, freshPhoto } = await setup();
    await verify();
    const photo1 = await freshPhoto();
    const photo2 = await freshPhoto(org);
    const results = await Promise.all([
      kit.as(neighbor).reports.create({ ...SITE, clientId: "auto-return-one", photoId: photo1, category: "general", severity: "small" }),
      kit.as(org).reports.create({ ...SITE, clientId: "auto-return-two", previousReportId: id, photoId: photo2, category: "general", severity: "small" }),
    ]);
    const ids = results.map((row) => row.id ?? row.duplicateOf);
    expect(ids[0]).toBe(ids[1]);
    expect((await get(null)).items.filter((item) => item.kind === "dumping_returned")).toHaveLength(1);
  });

  it("keeps later cycles on the original place and rejects a stale cleaned occurrence", async () => {
    const { neighbor, id, get, verify, freshPhoto } = await setup();
    await verify();
    const first = await kit.as(neighbor).reports.create({ ...SITE, clientId: "cycle-one-return", previousReportId: id, photoId: await freshPhoto(), category: "general", severity: "small" });
    await kit.db.update(reports).set({ status: "cleaned" }).where(eq(reports.id, first.id!));
    await expect(kit.as(neighbor).reports.create({ ...SITE, clientId: "stale-old-cycle", previousReportId: id, photoId: await freshPhoto(), category: "general", severity: "small" })).rejects.toThrow("return_changed");
    const next = await kit.as(neighbor).reports.create({ ...SITE, clientId: "cycle-two-return", previousReportId: first.id!, photoId: await freshPhoto(), category: "general", severity: "small" });
    expect((await kit.as(neighbor).reports.get({ id: next.id! })).placeId).toBe(id);
    expect((await get(null, next.id!)).current.id).toBe(next.id);
    expect((await get(null)).items.filter((item) => item.kind === "dumping_returned")).toHaveLength(2);
  });
});

describe("follower notifications", () => {
  it("tells followers once about new milestones, but not the people already involved", async () => {
    const { org, neighbor, admin, id, verify } = await setup();
    await kit.as(neighbor).following.set({ reportId: id, following: true });
    await kit.as(admin).following.set({ reportId: id, following: true });
    await kit.as(org).following.set({ reportId: id, following: true });
    await kit.settle();
    kit.sent.length = 0; // The report itself was made before anyone followed.
    await verify();
    await kit.settle();
    const updates = kit.sent.filter((n) => n.kind === "place_update");
    const bodies = updates.map((n) => n.body);
    expect(bodies).toContain("Yon netwayaj pwograme kote ou swiv la. Ou ka ofri èd.");
    expect(bodies).toContain("Kote ou swiv la netwaye epi verifye!");
    expect(bodies.some((b) => b.includes("kòmanse"))).toBe(false);
    expect(new Set(updates.map((n) => n.key)).size).toBe(updates.length);
    for (const n of updates) {
      expect(n.recipients).not.toContain(org.id); // Organizer of the cleanup.
      expect(n.path).toBe(`/report/${id}`);
    }
    // The admin verified it: not told about their own action, but about the planning.
    const verified = updates.find((n) => n.body.includes("verifye"))!;
    expect(verified.recipients).toEqual([neighbor.id]);
  });
});
