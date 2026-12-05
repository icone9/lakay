import { expect, it } from "vitest";
import { cleanupCalendar } from "./invitation";
it("escapes and folds calendar data without allowing title/description line injection", () => {
  const calendar = cleanupCalendar({ id: "c1", title: "è".repeat(80), description: "hello\r\nBEGIN:VEVENT;fake,\\value", startsAt: new Date("2026-12-06T13:00:00Z"), lat: 18.5, lng: -72.3 }, "https://api.test/invite/c1", new Date("2026-12-05T13:00:00Z"));
  expect(calendar).toContain("DTSTART:20261206T130000Z");
  expect(calendar.match(/\r\nBEGIN:VEVENT\r\n/g)).toHaveLength(1);
  for (const line of calendar.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(calendar).toContain("GEO:18.5;-72.3");
});
