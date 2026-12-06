/** Haiti wall-clock recurrence. Never derive future local hours by adding UTC weeks. */
export const SCHEDULE_TIME_ZONE = "America/Port-au-Prince";
export type RecurrenceRule = {
  frequency: "weekly" | "monthly";
  weekday: number;
  weekOfMonth: number; // 1–4 or -1 (last); ignored for weekly schedules
  time: string;
  startDate: string;
  endDate: string | null;
};
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHEDULE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function parts(at: number) {
  const p = formatter.formatToParts(at);
  const get = (key: string) => p.find(v => v.type === key)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
export function haitiDate(at = Date.now()): string { return parts(at).date; }
export function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}
export function validRule(rule: RecurrenceRule): boolean {
  return ["weekly", "monthly"].includes(rule.frequency) && Number.isInteger(rule.weekday) && rule.weekday >= 0 && rule.weekday <= 6
    && [-1, 1, 2, 3, 4].includes(rule.weekOfMonth) && /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time)
    && validDate(rule.startDate) && (!rule.endDate || (validDate(rule.endDate) && rule.endDate >= rule.startDate));
}
/** Missing DST hours are skipped; repeated hours use their first occurrence. */
export function haitiInstant(date: string, time: string): number | null {
  if (!validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const naive = Date.parse(`${date}T${time}:00Z`);
  const candidates = new Set<number>();
  for (const sample of [naive - 86400000, naive, naive + 86400000]) {
    const local = parts(sample);
    const offset = Date.parse(`${local.date}T${local.time}:00Z`) - sample;
    const candidate = naive - offset;
    const check = parts(candidate);
    if (check.date === date && check.time === time) candidates.add(candidate);
  }
  return candidates.size ? Math.min(...candidates) : null;
}
export function occurrenceOn(rule: RecurrenceRule, date: string): number | null {
  if (!validRule(rule) || !validDate(date) || date < rule.startDate || (rule.endDate && date > rule.endDate)) return null;
  const day = new Date(`${date}T12:00:00Z`);
  if (day.getUTCDay() !== rule.weekday) return null;
  if (rule.frequency === "monthly") {
    const ordinal = Math.ceil(day.getUTCDate() / 7);
    const last = new Date(day.getTime() + 7 * 86400000).getUTCMonth() !== day.getUTCMonth();
    if (rule.weekOfMonth === -1 ? !last : ordinal !== rule.weekOfMonth) return null;
  }
  return haitiInstant(date, rule.time);
}
/** Bounded preview, including today's occurrence only if its time is still ahead. */
export function nextOccurrences(rule: RecurrenceRule, now = Date.now(), limit = 3) {
  if (!validRule(rule)) return [];
  const first = haitiDate(now) > rule.startDate ? haitiDate(now) : rule.startDate;
  const start = Date.parse(`${first}T12:00:00Z`);
  const result: { date: string; startsAt: number }[] = [];
  for (let n = 0; n < 366 && result.length < Math.min(limit, 12); n++) {
    const date = new Date(start + n * 86400000).toISOString().slice(0, 10);
    if (rule.endDate && date > rule.endDate) break;
    const startsAt = occurrenceOn(rule, date);
    if (startsAt !== null && startsAt > now) result.push({ date, startsAt });
  }
  return result;
}

/** Tentative pickup windows only; never creates jobs, reminders, or paid service. */
export function pickupSchedulePreview(rule: { startDate: string; weekdays: number[]; windowStart: string; windowEnd: string }, now = Date.now(), limit = 6) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!validDate(rule.startDate) || !time.test(rule.windowStart) || !time.test(rule.windowEnd) || rule.windowStart >= rule.windowEnd || !rule.weekdays.length || rule.weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return [];
  const first = rule.startDate > haitiDate(now) ? rule.startDate : haitiDate(now);
  const seed = Date.parse(`${first}T12:00:00Z`);
  const result: { date: string; startsAt: number; endsAt: number }[] = [];
  for (let n = 0; n < 90 && result.length < Math.max(0, Math.min(12, limit)); n++) {
    const day = new Date(seed + n * 86400000);
    if (!rule.weekdays.includes(day.getUTCDay())) continue;
    const date = day.toISOString().slice(0, 10);
    const startsAt = haitiInstant(date, rule.windowStart), endsAt = haitiInstant(date, rule.windowEnd);
    if (startsAt !== null && endsAt !== null && startsAt > now && endsAt > startsAt) result.push({ date, startsAt, endsAt });
  }
  return result;
}
