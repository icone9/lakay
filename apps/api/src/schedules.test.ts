import { cleanups, teamMembers, teamSchedules } from "@lakay/db";
import { haitiDate, nextOccurrences } from "@lakay/db/recurrence";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { testKit, type TestKit } from "./test-kit";
let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });
const input = () => ({ title: "Samdi pou katye a", description: "Pote gan ak sak.", meetingPoint: "Devan mache a", lat: 18.5446, lng: -72.3029, frequency: "weekly" as const, weekday: 6, weekOfMonth: 1 as const, time: "08:00", startDate: haitiDate(), endDate: null });
async function setup() {
  const owner = await kit.makeUser("owner"); const member = await kit.makeUser("member");
  const team = await kit.as(owner).teams.create({ name: "Ekip Delmas", communityId: "delmas", clientId: "schedule-team" });
  await kit.as(member).teams.join(team);
  const values = { ...input(), teamId: team.id, clientId: "first-schedule" };
  const schedule = await kit.as(owner).schedules.create(values);
  const list = () => kit.as(null).schedules.list({ teamId: team.id });
  const first = async () => (await list())[0]!;
  const publish = async (user = owner) => { const s = await first(); return kit.as(user).schedules.publish({ id: schedule.id, version: s.version, date: s.occurrences[0]!.date }); };
  return { owner, member, team, schedule, values, list, first, publish };
}
describe("recurring team cleanups", () => {
  it("stores a reusable schedule idempotently without enrolling members or publishing events", async () => {
    const { owner, member, team, schedule, values, list } = await setup();
    expect(await kit.as(owner).schedules.create(values)).toEqual(schedule);
    expect(await kit.db.select().from(teamSchedules)).toHaveLength(1);
    expect(await kit.db.select().from(cleanups)).toHaveLength(0);
    const rows = await list(); expect(rows[0]?.occurrences).toHaveLength(3);
    expect(JSON.stringify(rows)).not.toMatch(/clientId|createdBy|phone|email/);
    expect(await kit.as(member).cleanups.mineUpcoming({ accountId: member.id })).toEqual([]);
    await expect(kit.as(member).schedules.create({ ...values, clientId: "member-schedule" })).rejects.toThrow("team_organizer_only");
    await expect(kit.as(null).schedules.create(values)).rejects.toThrow("Sign in required");
    await expect(kit.as(member).schedules.update({ ...input(), id: schedule.id, version: 1 })).rejects.toThrow("team_organizer_only");
    expect((await kit.as(owner).teams.get({ id: team.id, accountId: owner.id })).verified).toBe(0);
  });
  it("publishes exactly one cleanup under concurrent retries and preserves separate attendance", async () => {
    const { owner, member, schedule, first, publish } = await setup();
    const results = await Promise.all([publish(), publish()]);
    expect(results[0]).toEqual(results[1]);
    const detail = await kit.as(owner).cleanups.get(results[0]!);
    expect(detail.scheduleId).toBe(schedule.id); expect(detail.startsAt.getTime()).toBe((await first()).occurrences[0]?.startsAt);
    expect(detail.description).toContain("Pwen rankont: Devan mache a");
    expect(detail.participants.map(p => p.userId)).toEqual([owner.id]);
    expect((await kit.as(member).cleanups.get(results[0]!)).viewer.joined).toBe(false);
    expect(await kit.as(member).cleanups.mineUpcoming({ accountId: member.id })).toEqual([]);
    await kit.as(owner).cleanups.cancel(results[0]!);
    expect(await publish()).toEqual(results[0]);
    expect((await first()).occurrences[0]?.cleanup?.status).toBe("cancelled");
    expect(await kit.db.select().from(cleanups)).toHaveLength(1);
  });
  it("pauses, resumes and ends future publication without altering already published events", async () => {
    const { owner, schedule, first, publish, list } = await setup();
    const event = await publish(); const s = await first(); const next = s.occurrences[1]!;
    await kit.as(owner).schedules.setStatus({ id: schedule.id, version: 1, status: "paused" });
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 2, date: next.date })).rejects.toThrow("schedule_changed");
    expect((await kit.as(owner).cleanups.get(event)).status).toBe("planned");
    await kit.as(owner).schedules.setStatus({ id: schedule.id, version: 2, status: "active" });
    await kit.as(owner).schedules.setStatus({ id: schedule.id, version: 3, status: "ended" });
    expect(await list()).toHaveLength(0);
    await expect(kit.as(owner).schedules.setStatus({ id: schedule.id, version: 4, status: "active" })).rejects.toThrow("schedule_changed");
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 4, date: next.date })).rejects.toThrow("schedule_changed");
    expect((await kit.as(owner).cleanups.get(event)).status).toBe("planned");
  });
  it("rejects stale edits and publication, and does not duplicate a published local date after a time edit", async () => {
    const { owner, schedule, first, publish } = await setup(); const event = await publish(); const before = await first();
    await kit.as(owner).schedules.update({ ...input(), id: schedule.id, version: 1, time: "09:30", title: "Nouvo lè" });
    await expect(kit.as(owner).schedules.update({ ...input(), id: schedule.id, version: 1 })).rejects.toThrow("schedule_changed");
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 1, date: before.occurrences[1]!.date })).rejects.toThrow("schedule_changed");
    expect(await kit.as(owner).schedules.publish({ id: schedule.id, version: 2, date: before.occurrences[0]!.date })).toEqual(event);
    const unchanged = await kit.as(owner).cleanups.get(event); expect(unchanged.title).toBe(input().title);
    expect(unchanged.startsAt.getTime()).toBe(before.occurrences[0]?.startsAt);
    const next = await kit.as(owner).schedules.publish({ id: schedule.id, version: 2, date: before.occurrences[1]!.date });
    expect((await kit.as(owner).cleanups.get(next)).title).toBe("Nouvo lè");
  });
  it("allows active team organizers to publish but rejects removed/demoted organizers", async () => {
    const { owner, member, team, schedule, publish } = await setup();
    const [membership] = await kit.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, member.id)));
    await kit.as(owner).teams.manageMember({ id: team.id, membershipId: membership!.id, version: 1, action: "organizer" });
    const event = await publish(member); expect((await kit.as(member).cleanups.get(event)).organizerId).toBe(member.id);
    await kit.as(owner).teams.manageMember({ id: team.id, membershipId: membership!.id, version: 2, action: "remove" });
    await expect(publish(member)).rejects.toThrow("team_organizer_only");
    await expect(kit.as(member).schedules.setStatus({ id: schedule.id, version: 1, status: "paused" })).rejects.toThrow("team_organizer_only");
    await kit.as(member).cleanups.cancel(event);
  });
  it("validates dates, bounds, recurrence matches and existing cleanup quotas", async () => {
    const { owner, schedule, values, first, publish } = await setup();
    await expect(kit.as(owner).schedules.create({ ...values, clientId: "invalid-start", startDate: "2027-02-30" })).rejects.toThrow("schedule_invalid");
    await expect(kit.as(owner).schedules.create({ ...values, clientId: "invalid-range", endDate: "2020-01-01" })).rejects.toThrow("schedule_invalid");
    await expect(kit.as(owner).schedules.create({ ...values, clientId: "invalid-place", lat: 40 })).rejects.toThrow("outside_haiti");
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 1, date: "2020-01-01" })).rejects.toThrow("schedule_date_invalid");
    const s = await first();
    const mismatch = new Date(`${s.occurrences[0]!.date}T12:00:00Z`); mismatch.setUTCDate(mismatch.getUTCDate() + 1);
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 1, date: mismatch.toISOString().slice(0, 10) })).rejects.toThrow("schedule_date_invalid");
    for (const o of nextOccurrences(values, Date.now(), 3)) await kit.as(owner).schedules.publish({ id: schedule.id, version: 1, date: o.date });
    const fourth = nextOccurrences(values, Date.now(), 4)[3]!;
    await expect(kit.as(owner).schedules.publish({ id: schedule.id, version: 1, date: fourth.date })).rejects.toThrow("cleanup_limit");
    expect(await kit.db.select().from(cleanups)).toHaveLength(3);
    expect(await publish()).toBeDefined();
  });
});
