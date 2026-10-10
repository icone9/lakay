import { cleanups, type Db } from "@lakay/db";
import { LIMITS, POINTS } from "@lakay/db/rules";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { balance } from "./services/points";
import { testKit, type TestKit } from "./test-kit";

const SPOT = { lat: 18.5446, lng: -72.3029 };
const NEAR = { lat: 18.5448, lng: -72.3031 }; // ~30 m away
const FAR = { lat: 18.56, lng: -72.3029 }; // ~1.7 km away

let db: Db;
let makeUser: TestKit["makeUser"];
let makePhoto: TestKit["makePhoto"];
let as: TestKit["as"];

beforeEach(async () => {
  ({ db, makeUser, makePhoto, as } = await testKit());
});

async function propose(existing = false) {
  const creator = await makeUser("creator");
  const res = await as(creator).sites.create({
    photoId: await makePhoto(creator.id),
    ...SPOT,
    kind: "bin",
    name: "Kwen Delmas 33",
    existing,
  });
  return { creator, id: res.id! };
}

describe("disposal sites", () => {
  it("goes proposed → active (setup photo) → verified, paying proposer and builder", async () => {
    const { creator, id } = await propose();
    const builder = await makeUser("builder");
    const checker = await makeUser("checker");

    // A proposed site can't be checked "ok": it isn't there yet.
    await expect(as(checker).sites.check({ id, result: "ok", ...NEAR })).rejects.toThrow("wrong_status");
    // Setting it up needs a photo, taken on site.
    await expect(as(builder).sites.check({ id, result: "setup", ...NEAR })).rejects.toThrow("photo_invalid");
    await expect(
      as(builder).sites.check({ id, result: "setup", photoId: await makePhoto(builder.id), ...FAR }),
    ).rejects.toThrow("too_far");

    const setup = await as(builder).sites.check({ id, result: "setup", photoId: await makePhoto(builder.id), ...NEAR });
    expect(setup.verified).toBe(false);
    const after = await as(builder).sites.get({ id });
    expect(after.stage).toBe("active");
    expect(after.viewer.isCaretaker).toBe(true);
    expect(await balance(db, creator.id)).toBe(0);

    const res = await as(checker).sites.check({ id, result: "ok", ...NEAR });
    expect(res.verified).toBe(true);
    expect(await balance(db, creator.id)).toBe(POINTS.siteAdded);
    expect(await balance(db, builder.id)).toBe(POINTS.siteAdded + POINTS.siteChecked);
    expect(await balance(db, checker.id)).toBe(POINTS.siteChecked);
  });

  it("doesn't count the creator's own checks toward verification", async () => {
    const { creator, id } = await propose(true);
    await as(creator).sites.check({ id, result: "ok", ...NEAR });
    const other = await makeUser("other");
    const res = await as(other).sites.check({ id, result: "ok", ...NEAR });
    expect(res.verified).toBe(false);
    expect(LIMITS.siteChecksToVerify).toBe(2);
  });

  it("keeps the condition from the latest check, and pays once per site per day", async () => {
    const { id } = await propose(true);
    const neighbor = await makeUser("neighbor");
    const first = await as(neighbor).sites.check({ id, result: "full", ...NEAR });
    const second = await as(neighbor).sites.check({ id, result: "ok", ...NEAR });
    expect(first.paid).toBe(true);
    expect(second.paid).toBe(false);
    expect(await balance(db, neighbor.id)).toBe(POINTS.siteChecked);
    expect((await as(null).sites.get({ id })).condition).toBe("ok");
  });

  it("merges a second site of the same kind at the same spot", async () => {
    const { id } = await propose(true);
    const other = await makeUser("other");
    const dup = await as(other).sites.create({
      photoId: await makePhoto(other.id),
      ...NEAR,
      kind: "bin",
      name: "Poubèl la",
      existing: true,
    });
    expect(dup).toEqual({ id: null, duplicateOf: id });
  });

  it("lets caretakers edit, and only the creator (before verification) or an admin remove", async () => {
    const { creator, id } = await propose(true);
    const stranger = await makeUser("stranger");
    await expect(as(stranger).sites.update({ id, schedule: "Lendi" })).rejects.toThrow("caretaker_only");
    await as(stranger).sites.join({ id });
    await as(stranger).sites.update({ id, schedule: "Lendi ak Jedi maten" });
    expect((await as(null).sites.get({ id })).schedule).toBe("Lendi ak Jedi maten");

    await expect(as(stranger).sites.remove({ id })).rejects.toThrow("forbidden");
    await as(creator).sites.remove({ id });
    await expect(as(null).sites.get({ id })).rejects.toThrow("not_found");
  });

  it("lists nearby sites closest first, and records where a cleanup's bags went", async () => {
    const { id } = await propose(true);
    const near = await as(null).sites.nearby({ ...SPOT });
    expect(near[0]).toMatchObject({ id, caretakers: 1 });

    const organizer = await makeUser("org");
    const { id: cleanupId } = await as(organizer).cleanups.create({ title: "Netwaye", ...SPOT, startsAt: Date.now() });
    await as(organizer).cleanups.start({ id: cleanupId, photoId: await makePhoto(organizer.id), ...NEAR });
    // "site" needs a real, active site.
    await expect(
      as(organizer).cleanups.submit({
        id: cleanupId,
        photoId: await makePhoto(organizer.id),
        bagsCollected: 4,
        disposal: "site",
        ...NEAR,
      }),
    ).rejects.toThrow("site_invalid");
    await as(organizer).cleanups.submit({
      id: cleanupId,
      photoId: await makePhoto(organizer.id),
      bagsCollected: 4,
      disposal: "site",
      disposalSiteId: id,
      ...NEAR,
    });
    const [row] = await db.select().from(cleanups).where(eq(cleanups.id, cleanupId));
    expect(row).toMatchObject({ disposal: "site", disposalSiteId: id });
    expect((await as(null).cleanups.get({ id: cleanupId })).disposalSite).toMatchObject({ id, kind: "bin" });
  });
});
