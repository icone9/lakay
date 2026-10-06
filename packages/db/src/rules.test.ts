import { describe, expect, it } from "vitest";
import { boundingBox, distanceM, haitiDayStart, levelFor } from "./rules";

describe("distanceM", () => {
  it("is zero for the same point", () => {
    expect(distanceM({ lat: 18.5, lng: -72.3 }, { lat: 18.5, lng: -72.3 })).toBe(0);
  });

  it("measures Delmas → Pétion-Ville at roughly 3.8 km", () => {
    const d = distanceM({ lat: 18.5446, lng: -72.3029 }, { lat: 18.5125, lng: -72.2853 });
    expect(d).toBeGreaterThan(3600);
    expect(d).toBeLessThan(4100);
  });
});

describe("boundingBox", () => {
  it("contains points inside the radius", () => {
    const c = { lat: 18.5446, lng: -72.3029 };
    const box = boundingBox(c, 300);
    const inside = { lat: c.lat + 0.002, lng: c.lng + 0.002 };
    expect(distanceM(c, inside)).toBeLessThan(320);
    expect(inside.lat).toBeLessThan(box.maxLat);
    expect(inside.lng).toBeLessThan(box.maxLng);
  });
});

describe("levelFor", () => {
  it("starts at starter and points to the next threshold", () => {
    expect(levelFor(0)).toEqual({ index: 0, key: "starter", next: 100 });
  });
  it("reaches the top level with no next", () => {
    expect(levelFor(25_000)).toMatchObject({ key: "leader", next: null });
  });
});

describe("haitiDayStart", () => {
  it("returns Haiti midnight (UTC-4 during DST)", () => {
    // 2026-10-04 15:30 UTC is 11:30 in Port-au-Prince (EDT, UTC-4).
    const start = haitiDayStart(new Date("2026-10-04T15:30:00Z"));
    expect(new Date(start).toISOString()).toBe("2026-10-04T04:00:00.000Z");
  });
  it("handles the hours after UTC midnight that are still yesterday in Haiti", () => {
    const start = haitiDayStart(new Date("2026-10-05T02:00:00Z"));
    expect(new Date(start).toISOString()).toBe("2026-10-04T04:00:00.000Z");
  });
});
