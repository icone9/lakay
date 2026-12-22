import { describe, expect, it } from "vitest";
import { ACTIVE_SCALE, CLEAN_SCALE, rankColor, rankColors, WAITING_COLOR } from "./area-colors";

describe("area colours", () => {
  it("goes red to green for progress and votes", () => {
    expect(rankColor("progress", 0, 100)).toBe(CLEAN_SCALE[0]);
    expect(rankColor("progress", 19, 100)).toBe(CLEAN_SCALE[0]);
    expect(rankColor("progress", 20, 100)).toBe(CLEAN_SCALE[1]);
    expect(rankColor("progress", 70, 100)).toBe(CLEAN_SCALE[3]);
    expect(rankColor("progress", 100, 100)).toBe(CLEAN_SCALE[4]);
    expect(rankColor("vote", 1, 5)).toBe(CLEAN_SCALE[0]);
    expect(rankColor("vote", 3.5, 5)).toBe(CLEAN_SCALE[3]);
    expect(rankColor("vote", 5, 5)).toBe(CLEAN_SCALE[4]);
  });

  it("shades points against the best area, by square root", () => {
    expect(rankColor("points", 1000, 1000)).toBe(ACTIVE_SCALE[4]);
    // A quarter of the best is half by square root: the middle, not the palest.
    expect(rankColor("points", 250, 1000)).toBe(ACTIVE_SCALE[2]);
    expect(rankColor("points", 0, 1000)).toBe(ACTIVE_SCALE[0]);
    expect(rankColor("points", 0, 0)).toBe(ACTIVE_SCALE[0]);
  });

  it("colours waiting areas grey, ranked ones by value", () => {
    const colors = rankColors("vote", [{ communityId: "delmas", value: 4.6 }], ["carrefour"]);
    expect(colors.get("delmas")).toBe(CLEAN_SCALE[4]);
    expect(colors.get("carrefour")).toBe(WAITING_COLOR);
    expect(colors.get("hinche")).toBeUndefined();
  });
});
