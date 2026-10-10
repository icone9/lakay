import { pointTransactions, reports, type Db } from "@lakay/db";
import { POINTS } from "@lakay/db/rules";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { balance } from "./services/points";
import { testKit, type TestKit } from "./test-kit";

const SITE = { lat: 18.5446, lng: -72.3029 };
const NEAR = { lat: 18.5448, lng: -72.3031 }; // ~30 m away
const FAR = { lat: 18.56, lng: -72.3029 }; // ~1.7 km away

let db: Db;
let makeUser: TestKit["makeUser"];
let makePhoto: TestKit["makePhoto"];
let as: TestKit["as"];

/** Organizer + n participants, cleanup created at SITE, starting now. */
async function setup(participantCount = 2, reportId?: string) {
  const organizer = await makeUser("org");
  const participants = await Promise.all(
    Array.from({ length: participantCount }, (_, i) => makeUser(`p${i}`)),
  );
  const { id } = await as(organizer).cleanups.create({
    title: "Netwaye Delmas 33",
    ...SITE,
    startsAt: Date.now(),
    reportId,
  });
  for (const p of participants) await as(p).cleanups.join({ id });
  return { organizer, participants, id };
}

beforeEach(async () => {
  ({ db, makeUser, makePhoto, as } = await testKit());
});

describe("cleanup verification", () => {
  it("pays organizer and confirmed participants once verified by two confirmations", async () => {
    const { organizer, participants, id } = await setup(2);

    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    await as(participants[0]!).cleanups.confirm({ id, ...NEAR });
    await as(participants[1]!).cleanups.confirm({ id, ...NEAR });
    // Confirmed while active: nothing paid until the AFTER photo is in.
    expect(await balance(db, participants[0]!.id)).toBe(0);

    const res = await as(organizer).cleanups.submit({
      id,
      photoId: await makePhoto(organizer.id),
      disposal: "truck", bagsCollected: 12,
      ...NEAR,
    });
    expect(res.verified).toBe(true);

    expect(await balance(db, organizer.id)).toBe(POINTS.cleanupAttended + POINTS.cleanupOrganized);
    expect(await balance(db, participants[0]!.id)).toBe(POINTS.cleanupAttended);
    expect(await balance(db, participants[1]!.id)).toBe(POINTS.cleanupAttended);
  });

  it("waits for the second confirmation after submit, and never pays twice", async () => {
    const { organizer, participants, id } = await setup(2);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    await as(participants[0]!).cleanups.confirm({ id, ...NEAR });
    const submitted = await as(organizer).cleanups.submit({
      id,
      photoId: await makePhoto(organizer.id),
      disposal: "truck", bagsCollected: 3,
      ...NEAR,
    });
    expect(submitted.verified).toBe(false);

    const last = await as(participants[1]!).cleanups.confirm({ id, ...NEAR });
    expect(last.verified).toBe(true);

    // A late re-confirm must not re-pay.
    await expect(as(participants[1]!).cleanups.confirm({ id, ...NEAR })).rejects.toThrow(
      "wrong_status",
    );
    const rows = await db
      .select()
      .from(pointTransactions)
      .where(eq(pointTransactions.userId, participants[1]!.id));
    expect(rows).toHaveLength(1);
  });

  it("refuses confirmations from far away", async () => {
    const { organizer, participants, id } = await setup(1);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    await expect(as(participants[0]!).cleanups.confirm({ id, ...FAR })).rejects.toThrow("too_far");
  });

  it("refuses an organizer starting from far away", async () => {
    const { organizer, id } = await setup(0);
    await expect(
      as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...FAR }),
    ).rejects.toThrow("too_far");
  });

  it("refuses the organizer confirming their own cleanup as a participant count", async () => {
    const { organizer, participants, id } = await setup(1);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    await as(organizer).cleanups.confirm({ id, ...NEAR });
    await as(participants[0]!).cleanups.confirm({ id, ...NEAR });
    const res = await as(organizer).cleanups.submit({
      id,
      photoId: await makePhoto(organizer.id),
      disposal: "truck", bagsCollected: 1,
      ...NEAR,
    });
    // Only one non-organizer confirmation: not enough.
    expect(res.verified).toBe(false);
  });

  it("refuses reusing the BEFORE photo as the AFTER photo", async () => {
    const { organizer, id } = await setup(0);
    const photoId = await makePhoto(organizer.id);
    await as(organizer).cleanups.start({ id, photoId, ...NEAR });
    await expect(
      as(organizer).cleanups.submit({ id, photoId, disposal: "truck", bagsCollected: 1, ...NEAR }),
    ).rejects.toThrow("photo_reused");
  });

  it("pays the reporter when their hotspot gets cleaned, and only then", async () => {
    const reporter = await makeUser("reporter");
    const created = await as(reporter).reports.create({
      clientId: "client-0001",
      photoId: await makePhoto(reporter.id),
      ...SITE,
      category: "plastic",
      severity: "large",
    });
    expect(created.id).toBeTruthy();
    expect(await balance(db, reporter.id)).toBe(0);

    const { organizer, participants, id } = await setup(2, created.id!);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    for (const p of participants) await as(p).cleanups.confirm({ id, ...NEAR });
    await as(organizer).cleanups.submit({
      id,
      photoId: await makePhoto(organizer.id),
      disposal: "truck", bagsCollected: 5,
      ...NEAR,
    });

    expect(await balance(db, reporter.id)).toBe(POINTS.reportCleaned);
    const [report] = await db.select().from(reports).where(eq(reports.id, created.id!));
    expect(report?.status).toBe("cleaned");
  });

  it("caps paid attendance per day", async () => {
    const walker = await makeUser("walker");
    for (let i = 0; i < 4; i++) {
      const { organizer, participants, id } = await setup(1);
      await as(walker).cleanups.join({ id });
      await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
      await as(participants[0]!).cleanups.confirm({ id, ...NEAR });
      await as(walker).cleanups.confirm({ id, ...NEAR });
      await as(organizer).cleanups.submit({
        id,
        photoId: await makePhoto(organizer.id),
        disposal: "truck", bagsCollected: 1,
        ...NEAR,
      });
    }
    expect(await balance(db, walker.id)).toBe(3 * POINTS.cleanupAttended);
  });
});

describe("reports", () => {
  it("is idempotent on clientId and merges duplicates nearby", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");
    const input = {
      clientId: "client-aaaa",
      ...SITE,
      category: "general" as const,
      severity: "medium" as const,
    };
    const first = await as(a).reports.create({ ...input, photoId: await makePhoto(a.id) });
    const retry = await as(a).reports.create({ ...input, photoId: await makePhoto(a.id) });
    expect(retry.id).toBe(first.id);

    // A report belongs to the commune it's in, not the reporter's home commune.
    const [row] = await db.select().from(reports).where(eq(reports.id, first.id!));
    expect(row?.communityId).toBe("delmas");

    const dup = await as(b).reports.create({
      ...input,
      clientId: "client-bbbb",
      lat: SITE.lat + 0.0001,
      photoId: await makePhoto(b.id),
    });
    expect(dup).toEqual({ id: null, duplicateOf: first.id });
  });

  it("rejects locations outside Haiti", async () => {
    const a = await makeUser("a");
    await expect(
      as(a).reports.create({
        clientId: "client-miami",
        photoId: await makePhoto(a.id),
        lat: 25.76,
        lng: -80.19,
        category: "general",
        severity: "small",
      }),
    ).rejects.toThrow("outside_haiti");
  });
});

describe("leaderboard", () => {
  it("ranks communities by points in the period", async () => {
    const { organizer, participants, id } = await setup(2);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    for (const p of participants) await as(p).cleanups.confirm({ id, ...NEAR });
    await as(organizer).cleanups.submit({
      id,
      photoId: await makePhoto(organizer.id),
      disposal: "truck", bagsCollected: 1,
      ...NEAR,
    });
    const board = await as(null).leaderboard.communities({ period: "week" });
    expect(board[0]).toMatchObject({ communityId: "delmas", contributors: 3 });
    expect(board[0]!.points).toBe(3 * POINTS.cleanupAttended + POINTS.cleanupOrganized);
  });
});

describe("impact", () => {
  it("counts only verified cleanups and pages the gallery", async () => {
    const { organizer, participants, id } = await setup(2);
    await as(organizer).cleanups.start({ id, photoId: await makePhoto(organizer.id), ...NEAR });
    for (const p of participants) await as(p).cleanups.confirm({ id, ...NEAR });
    await as(organizer).cleanups.submit({ id, photoId: await makePhoto(organizer.id), disposal: "truck", bagsCollected: 7, ...NEAR });
    // A second one that never got verified must not show up.
    await setup(1);

    const summary = await as(null).impact.summary({});
    expect(summary).toEqual({ cleanups: 1, bags: 7, communes: 1, people: 3, hotspotsCleaned: 0 });

    const gallery = await as(null).impact.gallery({});
    expect(gallery.items).toHaveLength(1);
    expect(gallery.items[0]).toMatchObject({ id, people: 3, bagsCollected: 7, communityName: "Delmas", department: "Lwès" });
    expect(gallery.nextCursor).toBeNull();

    expect((await as(null).impact.summary({ department: "Nò" })).cleanups).toBe(0);
  });
});
