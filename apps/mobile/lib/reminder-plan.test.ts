import { describe, expect, it } from "vitest";
import { cleanupReturnPath, reminderPlan } from "./reminder-plan";

const now = Date.parse("2026-12-05T12:00:00Z");
const event = { id: "cleanup-1", title: "Delmas", startsAt: new Date(now + 48 * 3_600_000), status: "planned" };

describe("cleanup reminders", () => {
  it("plans only opted-in, planned cleanups and only future alerts", () => {
    expect(reminderPlan("a", [event], [], now)).toEqual([]);
    expect(reminderPlan("a", [{ ...event, status: "cancelled" }], [event.id], now)).toEqual([]);
    const plan = reminderPlan("a", [event], [event.id], now);
    expect(plan.map((p) => p.hours)).toEqual([24, 1]);
    expect(plan[0]!.at).toBe(now + 24 * 3_600_000);
    expect(reminderPlan("a", [event], [event.id], now + 25 * 3_600_000).map((p) => p.hours)).toEqual([1]);
  });
  it("uses account/date-specific stable ids so old reminders can be cancelled", () => {
    const first = reminderPlan("a", [event], [event.id], now)[0]!.identifier;
    expect(reminderPlan("a", [event], [event.id], now)[0]!.identifier).toBe(first);
    expect(reminderPlan("b", [event], [event.id], now)[0]!.identifier).not.toBe(first);
    expect(reminderPlan("a", [{ ...event, startsAt: new Date(now + 49 * 3_600_000) }], [event.id], now)[0]!.identifier).not.toBe(first);
  });
  it("reserves room under device scheduling limits", () => {
    const events = Array.from({ length: 50 }, (_, i) => ({ ...event, id: `c-${i}` }));
    expect(reminderPlan("a", events, events.map((e) => e.id), now)).toHaveLength(60);
  });
});

it("resumes only valid internal cleanup links after authentication", () => {
  expect(cleanupReturnPath("/cleanup/abc_12-3")).toBe("/cleanup/abc_12-3");
  for (const value of ["https://bad.test", "//bad.test", "/admin", "/cleanup/../admin", ["/cleanup/id"], "/cleanup/id?admin=true"]) {
    expect(cleanupReturnPath(value)).toBeNull();
  }
});
