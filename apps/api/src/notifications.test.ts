import { pushDevices } from "@lakay/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { acceptedButUnreadable, apiBaseUrl, beeperNotifier, createNotifier } from "./lib/notifications";
import { testKit, type TestKit } from "./test-kit";

const SITE = { lat: 18.5446, lng: -72.3029 };
const NEAR = { lat: 18.5448, lng: -72.3031 };

let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });

async function startedCleanup(participantCount: number, reportId?: string) {
  const organizer = await kit.makeUser("org");
  const participants = await Promise.all(Array.from({ length: participantCount }, (_, i) => kit.makeUser(`p${i}`)));
  const { id } = await kit.as(organizer).cleanups.create({ title: "Netwaye Delmas 33", ...SITE, startsAt: Date.now(), reportId });
  for (const p of participants) await kit.as(p).cleanups.join({ id });
  await kit.as(organizer).cleanups.start({ id, photoId: await kit.makePhoto(organizer.id), ...NEAR });
  const submit = async () => kit.as(organizer).cleanups.submit({
    id, photoId: await kit.makePhoto(organizer.id), disposal: "truck", bagsCollected: 4, ...NEAR,
  });
  return { organizer, participants, id, submit };
}

const ofKind = (kind: string) => kit.sent.filter((n) => n.kind === kind);

describe("cleanup notifications", () => {
  it("asks only participants who have not confirmed, once submitted", async () => {
    const { organizer, participants: [p0, p1, p2], id, submit } = await startedCleanup(3);
    await kit.as(p0!).cleanups.confirm({ id, ...NEAR });
    expect((await submit()).verified).toBe(false);
    await kit.settle();

    const [notice] = ofKind("cleanup_confirm_needed");
    expect(new Set(notice!.recipients)).toEqual(new Set([p1!.id, p2!.id]));
    expect(notice!.recipients).not.toContain(organizer.id);
    expect(notice!.path).toBe(`/cleanup/${id}`);
    expect(notice!.key).toBe(`cleanup-confirm-needed:${id}`);
    expect(ofKind("cleanup_verified")).toHaveLength(0);
  });

  it("tells everyone who was there once verified, except whoever verified it", async () => {
    const { organizer, participants: [p0, p1], id, submit } = await startedCleanup(2);
    await kit.as(p0!).cleanups.confirm({ id, ...NEAR });
    await submit();
    expect((await kit.as(p1!).cleanups.confirm({ id, ...NEAR })).verified).toBe(true);
    await kit.settle();

    const verified = ofKind("cleanup_verified");
    expect(verified).toHaveLength(1);
    expect(new Set(verified[0]!.recipients)).toEqual(new Set([organizer.id, p0!.id]));
  });

  it("tells the reporter their spot was cleaned, once, without a duplicate for attendees", async () => {
    const reporter = await kit.makeUser("reporter");
    const report = await kit.as(reporter).reports.create({
      clientId: "client-0001", photoId: await kit.makePhoto(reporter.id), ...SITE, category: "plastic", severity: "large",
    });
    const { organizer, participants, id, submit } = await startedCleanup(2, report.id!);
    for (const p of participants) await kit.as(p).cleanups.confirm({ id, ...NEAR });
    expect((await submit()).verified).toBe(true);
    await kit.settle();

    // The organizer verified it by submitting: participants are told, the organizer is not.
    expect(new Set(ofKind("cleanup_verified")[0]!.recipients)).toEqual(new Set(participants.map((p) => p.id)));
    expect(ofKind("cleanup_verified")[0]!.recipients).not.toContain(organizer.id);
    const cleaned = ofKind("cleanup_report_cleaned");
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0]!.recipients).toEqual([reporter.id]);
    expect(ofKind("cleanup_confirm_needed")).toHaveLength(0);
  });

  it("tells the organizer why an admin rejected it, and attendees when an admin verifies", async () => {
    const admin = await kit.makeUser("admin", "admin");
    const rejected = await startedCleanup(1);
    await rejected.submit();
    await kit.as(admin).cleanups.adminReject({ id: rejected.id, reason: "Foto APRE a pa montre kote a." });

    const verified = await startedCleanup(1);
    await kit.as(verified.participants[0]!).cleanups.confirm({ id: verified.id, ...NEAR });
    await verified.submit();
    await kit.as(admin).cleanups.adminVerify({ id: verified.id });
    await kit.settle();

    const [rejection] = ofKind("cleanup_rejected");
    expect(rejection!.recipients).toEqual([rejected.organizer.id]);
    expect(rejection!.body).toContain("Foto APRE a pa montre kote a.");
    const [ok] = ofKind("cleanup_verified");
    expect(new Set(ok!.recipients)).toEqual(new Set([verified.organizer.id, verified.participants[0]!.id]));
  });

  it("never fails the action when the notifier is down", async () => {
    const { submit } = await startedCleanup(2);
    kit.setNotifierFailing(true);
    expect((await submit()).verified).toBe(false);
    await kit.settle();
    expect(kit.sent).toHaveLength(0);
  });
});

describe("push devices", () => {
  it("moves a token to whoever signs in on the phone, and releases only your own", async () => {
    const a = await kit.makeUser("a");
    const b = await kit.makeUser("b");
    const token = "fcm-token-0123456789";
    expect(await kit.as(a).notifications.registerDevice({ token, platform: "android" })).toEqual({ confirmed: true });
    await kit.as(b).notifications.registerDevice({ token, platform: "android" });
    const [row] = await kit.db.select().from(pushDevices).where(eq(pushDevices.token, token));
    expect(row!.userId).toBe(b.id);
    expect(row!.confirmedAt).toBeInstanceOf(Date);

    // A's stale phone signing out must not detach B.
    await kit.as(a).notifications.unregisterDevice({ token });
    expect(await kit.db.select().from(pushDevices)).toHaveLength(1);
    expect(kit.devices.released).toEqual([]);

    expect(await kit.as(null).notifications.releaseDevice({ token })).toEqual({ released: true });
    expect(await kit.db.select().from(pushDevices)).toHaveLength(0);
    expect(kit.devices.released).toEqual([token]);
  });

  it("mints an inbox session only for the signed-in user", async () => {
    const a = await kit.makeUser("a");
    expect(await kit.as(a).notifications.widgetSession()).toEqual({ token: `session-${a.id}`, expiresAt: 1, subscriberId: a.id });
    await expect(kit.as(null).notifications.widgetSession()).rejects.toThrow("Sign in required");
  });
});

describe("notifier setup", () => {
  it("logs in development, refuses production without keys, and ignores the dashboard URL", () => {
    const base = { APP_URL: "http://t", AUTH_SECRET: "x" };
    expect(createNotifier({ ...base, NODE_ENV: "development" })).toBeDefined();
    expect(() => createNotifier({ ...base, NODE_ENV: "production" })).toThrow("not configured");
    expect(apiBaseUrl("https://beeper.iconeht.com")).toBeUndefined();
    expect(apiBaseUrl("https://api.beeper.iconeht.com")).toBe("https://api.beeper.iconeht.com");
  });

  it("maps a notice to one Beeper trigger and treats an unreadable 2xx as sent", async () => {
    const calls: unknown[] = [];
    const client = { triggerNotification: async (input: unknown) => { calls.push(input); } };
    await beeperNotifier(client as never).send({
      kind: "cleanup_verified", recipients: ["u1"], title: "T", body: "B", path: "/cleanup/c1",
      data: { cleanupId: "c1" }, key: "k1", androidChannel: "cleanups",
    });
    expect(calls).toEqual([{
      channels: ["in_app", "push"], category: "transactional", subscriberIds: ["u1"],
      variables: { subject: "T", message: "B" }, metadata: { cleanupId: "c1", kind: "cleanup_verified", url: "/cleanup/c1" },
      actionUrl: "/cleanup/c1", idempotencyKey: "k1", push: { androidChannelId: "cleanups" },
    }]);

    const unreadable = Object.assign(new Error("Beeper API returned non-JSON response"), { status: 200 });
    expect(acceptedButUnreadable(unreadable)).toBe(true);
    const failing = { triggerNotification: async () => { throw unreadable; } };
    await expect(beeperNotifier(failing as never).send({ kind: "k", recipients: ["u"], title: "", body: "", path: "/", key: "k" })).resolves.toBeUndefined();
  });
});
