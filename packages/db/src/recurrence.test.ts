import { describe, expect, it } from "vitest";
import { haitiDate, haitiInstant, nextOccurrences, occurrenceOn, validRule, type RecurrenceRule } from "./recurrence";
const weekly: RecurrenceRule = { frequency: "weekly", weekday: 6, weekOfMonth: 1, time: "08:00", startDate: "2026-12-01", endDate: null };
describe("Haiti recurring cleanup dates", () => {
  it("previews future weekly dates and honors inclusive end dates", () => {
    const now = Date.parse("2026-12-06T18:00:00Z");
    expect(nextOccurrences(weekly, now).map(o => o.date)).toEqual(["2026-12-12", "2026-12-19", "2026-12-26"]);
    expect(nextOccurrences({ ...weekly, endDate: "2026-12-19" }, now).map(o => o.date)).toEqual(["2026-12-12", "2026-12-19"]);
    expect(occurrenceOn(weekly, "2026-11-28")).toBeNull();
    expect(occurrenceOn(weekly, "2026-12-13")).toBeNull();
  });
  it("supports first and last weekdays across months, leap years, and year boundaries", () => {
    const rule = { ...weekly, frequency: "monthly" as const, weekday: 0 };
    expect(nextOccurrences(rule, Date.parse("2026-12-06T00:00:00Z")).map(o => o.date)).toEqual(["2026-12-06", "2027-01-03", "2027-02-07"]);
    expect(nextOccurrences({ ...rule, weekOfMonth: -1 }, Date.parse("2026-12-06T18:00:00Z")).map(o => o.date)).toEqual(["2026-12-27", "2027-01-31", "2027-02-28"]);
    expect(occurrenceOn({ ...rule, startDate: "2028-02-01", weekday: 2, weekOfMonth: -1 }, "2028-02-29")).not.toBeNull();
  });
  it("preserves local hours across DST instead of adding fixed UTC weeks", () => {
    const rule = { ...weekly, weekday: 0, startDate: "2026-03-01" };
    const dates = nextOccurrences(rule, Date.parse("2026-02-28T12:00:00Z"));
    expect(dates.map(o => new Date(o.startsAt).toISOString())).toEqual(["2026-03-01T13:00:00.000Z", "2026-03-08T12:00:00.000Z", "2026-03-15T12:00:00.000Z"]);
    expect(haitiInstant("2026-03-08", "02:30")).toBeNull();
    expect(new Date(haitiInstant("2026-11-01", "01:30")!).toISOString()).toBe("2026-11-01T05:30:00.000Z");
  });
  it("skips passed local times, rejects impossible inputs, and bounds previews", () => {
    expect(haitiDate(Date.parse("2026-12-07T02:00:00Z"))).toBe("2026-12-06");
    expect(nextOccurrences(weekly, Date.parse("2026-12-12T13:00:00Z"), 1)[0]?.date).toBe("2026-12-19");
    for (const changes of [{ time: "24:00" }, { time: "8:00" }, { weekday: 7 }, { weekOfMonth: 5 }, { startDate: "2026-02-30" }, { endDate: "2026-11-01" }]) {
      expect(validRule({ ...weekly, ...changes })).toBe(false);
      expect(nextOccurrences({ ...weekly, ...changes })).toEqual([]);
    }
    expect(nextOccurrences(weekly, Date.parse("2026-12-01T00:00:00Z"), 100)).toHaveLength(12);
  });
});
