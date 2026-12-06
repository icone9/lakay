import { expect, it } from "vitest";
import { haitiInstant, pickupSchedulePreview } from "./recurrence";
it("previews multiple weekly days in Haiti time, rolling past expired windows without creating jobs", () => {
  const rule = { startDate: '2027-03-01', weekdays: [1, 4], windowStart: '08:00', windowEnd: '12:00' };
  const preview = pickupSchedulePreview(rule, haitiInstant('2027-03-01', '09:00')!, 3);
  expect(preview.map(p => p.date)).toEqual(['2027-03-04', '2027-03-08', '2027-03-11']);
  expect(preview[0]!.startsAt).toBe(haitiInstant('2027-03-04', '08:00'));
  expect(preview[0]!.endsAt).toBe(haitiInstant('2027-03-04', '12:00'));
  expect(pickupSchedulePreview({ ...rule, startDate: '2027-03-11' }, haitiInstant('2027-03-01', '07:00')!, 1)[0]!.date).toBe('2027-03-11');
});
it("keeps local arrival hours across DST and skips impossible transition windows", () => {
  const rule = { startDate: '2027-03-07', weekdays: [0], windowStart: '08:00', windowEnd: '12:00' };
  const preview = pickupSchedulePreview(rule, haitiInstant('2027-03-07', '07:00')!, 2);
  expect(preview[1]!.startsAt - preview[0]!.startsAt).toBe(167 * 3600000);
  expect(pickupSchedulePreview({ ...rule, startDate: '2027-03-14', windowStart: '02:30' }, haitiInstant('2027-03-13', '07:00')!, 1)[0]!.date).toBe('2027-03-21');
});
it("rejects invalid dates, days and overnight windows, and bounds previews", () => {
  const rule = { startDate: '2027-03-01', weekdays: [1], windowStart: '08:00', windowEnd: '12:00' };
  for (const invalid of [{ startDate: '2027-02-30' }, { weekdays: [] }, { weekdays: [7] }, { windowEnd: '08:00' }, { windowEnd: '07:00' }]) expect(pickupSchedulePreview({ ...rule, ...invalid })).toEqual([]);
  expect(pickupSchedulePreview(rule, haitiInstant('2027-03-01', '07:00')!, 100)).toHaveLength(12);
});
