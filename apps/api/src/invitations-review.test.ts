import { cleanups, reports } from "@lakay/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { invitationRoutes } from "./invitations";
import type { Services } from "./lib/context";
import { balance } from "./services/points";
import { testKit, type TestKit } from "./test-kit";
let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });
const SITE = { lat: 18.5446, lng: -72.3029 };
async function submitted() {
  const organizer = await kit.makeUser("org");
  const id = (await kit.as(organizer).cleanups.create({ ...SITE, title: "Delmas", startsAt: Date.now() })).id;
  await kit.as(organizer).cleanups.start({ id, photoId: await kit.makePhoto(organizer.id), ...SITE });
  await kit.as(organizer).cleanups.submit({ id, photoId: await kit.makePhoto(organizer.id), bagsCollected: 4, disposal: "truck", ...SITE });
  return { id, organizer };
}

describe("admin review", () => {
  it("protects the queue and decisions, records approval, and refuses stale/own decisions", async () => {
    const { id, organizer } = await submitted();
    const admin = await kit.makeUser("admin", "admin");
    await expect(kit.as(null).cleanups.reviewQueue({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(kit.as(organizer).cleanups.reviewQueue({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(kit.as(organizer).cleanups.adminVerify({ id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const page = await kit.as(admin).cleanups.reviewQueue({});
    expect(page.items.map((i) => i.id)).toEqual([id]);
    expect(page.items[0]!.beforeUrl).toContain("/media/");
    await kit.as(admin).cleanups.adminVerify({ id });
    const reviewed = await kit.as(organizer).cleanups.get({ id });
    expect(reviewed.reviewedBy).toBe(admin.id);
    expect(reviewed.reviewedAt).not.toBeNull();
    expect(await balance(kit.db, organizer.id)).toBe(150);
    await expect(kit.as(admin).cleanups.adminReject({ id, reason: "Too late" })).rejects.toThrow("review_changed");
    await expect(kit.as(admin).cleanups.adminVerify({ id })).rejects.toThrow("review_changed");
    expect(await balance(kit.db, organizer.id)).toBe(150);
    const own = await kit.as(admin).cleanups.create({ ...SITE, title: "Own cleanup", startsAt: Date.now() });
    await expect(kit.as(admin).cleanups.adminVerify(own)).rejects.toThrow("admin_own_cleanup");
    await expect(kit.as(admin).cleanups.adminReject({ ...own, reason: "My reason" })).rejects.toThrow("admin_own_cleanup");
  });
  it("requires a reason, records rejection, and reopens the associated report without points", async () => {
    const { id, organizer } = await submitted();
    const photoId = await kit.makePhoto(organizer.id);
    const [report] = await kit.db.insert(reports).values({ userId: organizer.id, photoId, ...SITE, category: "plastic", severity: "small", clientId: "review-test", status: "planned" }).returning();
    await kit.db.update(cleanups).set({ reportId: report!.id }).where(eq(cleanups.id, id));
    const admin = await kit.makeUser("admin", "admin");
    await expect(kit.as(admin).cleanups.adminReject({ id, reason: " " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await kit.as(admin).cleanups.adminReject({ id, reason: "Photos do not match the location" });
    const result = await kit.as(organizer).cleanups.get({ id });
    expect(result.status).toBe("rejected");
    expect(result.reviewReason).toBe("Photos do not match the location");
    expect(result.reviewedBy).toBe(admin.id);
    expect(await balance(kit.db, organizer.id)).toBe(0);
    expect((await kit.db.select().from(reports).where(eq(reports.id, report!.id)))[0]!.status).toBe("open");
    expect((await kit.as(admin).cleanups.reviewQueue({})).items).toEqual([]);
  });
  it("paginates equal-time submissions without skipping or repeating them", async () => {
    const admin = await kit.makeUser("admin", "admin");
    const owner = await kit.makeUser("owner");
    const createdAt = new Date();
    for (let i = 0; i < 21; i++) await kit.db.insert(cleanups).values({ id: `page-${String(i).padStart(2, "0")}`, organizerId: owner.id, ...SITE, title: "Queue", startsAt: createdAt, createdAt, status: "submitted" });
    const first = await kit.as(admin).cleanups.reviewQueue({});
    expect(first.items).toHaveLength(20);
    await expect(kit.as(admin).cleanups.adminVerify({ id: "page-00" })).rejects.toThrow("review_missing_evidence");
    expect(first.nextCursor).not.toBeNull();
    const second = await kit.as(admin).cleanups.reviewQueue({ cursor: first.nextCursor! });
    expect(second.items.map((i) => i.id)).toEqual(["page-20"]);
    expect(second.nextCursor).toBeNull();
  });
});

it("exposes only the signed-in person's future, joined, planned cleanups for reminders", async () => {
  const owner = await kit.makeUser("owner");
  const other = await kit.makeUser("other");
  const future = Date.now() + 2 * 86_400_000;
  const { id } = await kit.as(owner).cleanups.create({ ...SITE, title: "Tomorrow", startsAt: future });
  expect(await kit.as(other).cleanups.mineUpcoming({ accountId: other.id })).toEqual([]);
  await expect(kit.as(other).cleanups.mineUpcoming({ accountId: owner.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  await kit.as(other).cleanups.join({ id });
  expect((await kit.as(other).cleanups.mineUpcoming({ accountId: other.id })).map((i) => i.id)).toEqual([id]);
  await kit.as(other).cleanups.leave({ id });
  expect(await kit.as(other).cleanups.mineUpcoming({ accountId: other.id })).toEqual([]);
  await kit.as(owner).cleanups.cancel({ id });
  expect(await kit.as(owner).cleanups.mineUpcoming({ accountId: owner.id })).toEqual([]);
});

it("renders safe public invitations and calendar downloads, and handles closed/missing events", async () => {
  const owner = await kit.makeUser("owner");
  const { id } = await kit.as(owner).cleanups.create({ ...SITE, title: '<script>alert("hi")</script>', description: "Bring gloves", startsAt: Date.now() + 86_400_000 });
  const services = { db: kit.db, config: { APP_URL: "https://api.lakay.test" } } as Services;
  const app = invitationRoutes(() => services);
  const response = await app.request(`http://192.168.1.2:3101/${id}`);
  expect(response.status).toBe(200);
  const page = await response.text();
  expect(page).toContain("&lt;script&gt;");
  expect(page).not.toContain('<script>alert');
  expect(page).toContain(`lakay://cleanup/${id}`);
  expect(page).toContain(`http://192.168.1.2:3101/invite/${id}.ics`);
  const calendar = await app.request(`/${id}.ics`);
  expect(calendar.headers.get("content-type")).toContain("text/calendar");
  expect(await calendar.text()).toContain("TRIGGER:-PT1H");
  await kit.as(owner).cleanups.cancel({ id });
  expect((await app.request(`/${id}.ics`)).status).toBe(409);
  expect(await (await app.request(`/${id}`)).text()).toContain("Netwayaj sa a anile");
  expect((await app.request("/missing")).status).toBe(404);
});
