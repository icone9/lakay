import { cleanups, teamSchedules } from "@lakay/db";
import { communeAt } from "@lakay/db/places";
import { nextOccurrences, occurrenceOn, validDate, validRule } from "@lakay/db/recurrence";
import { LIMITS } from "@lakay/db/rules";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { inHaiti, latLng } from "../lib/geo";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { assertTeamOrganizer, loadTeam } from "../services/teams";
import type { Db } from "@lakay/db";

const id = z.string().min(1).max(64);
const version = z.number().int().positive();
const date = z.string().refine(validDate, "schedule_invalid");
const template = z.object({
  title: z.string().trim().min(3).max(80), description: z.string().trim().max(700).default(""),
  meetingPoint: z.string().trim().min(3).max(120), ...latLng,
  frequency: z.enum(["weekly", "monthly"]), weekday: z.number().int().min(0).max(6),
  weekOfMonth: z.union([z.literal(-1), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "schedule_invalid"),
  startDate: date, endDate: date.nullable(),
});
function validate(input: z.infer<typeof template>) {
  if (!validRule(input)) fail("BAD_REQUEST", "schedule_invalid");
  if (!inHaiti(input.lat, input.lng)) fail("BAD_REQUEST", "outside_haiti");
}
function organizerGuard(teamId: string, userId: string) {
  return sql`EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id = t.id
    WHERE t.id = ${teamId} AND m.user_id = ${userId} AND m.status = 'active' AND (t.owner_id = ${userId} OR m.role = 'organizer'))`;
}
async function load(db: Db, scheduleId: string) {
  const [schedule] = await db.select().from(teamSchedules).where(eq(teamSchedules.id, scheduleId));
  if (!schedule) fail("NOT_FOUND", "not_found");
  return schedule;
}
const publicFields = {
  id: teamSchedules.id, teamId: teamSchedules.teamId, title: teamSchedules.title, description: teamSchedules.description,
  meetingPoint: teamSchedules.meetingPoint, lat: teamSchedules.lat, lng: teamSchedules.lng,
  frequency: teamSchedules.frequency, weekday: teamSchedules.weekday, weekOfMonth: teamSchedules.weekOfMonth,
  time: teamSchedules.time, startDate: teamSchedules.startDate, endDate: teamSchedules.endDate,
  status: teamSchedules.status, version: teamSchedules.version,
};

export const schedulesRouter = router({
  list: publicProcedure.input(z.object({ teamId: id })).query(async ({ ctx, input }) => {
    await loadTeam(ctx.db, input.teamId);
    const rows = await ctx.db.select(publicFields).from(teamSchedules).where(and(eq(teamSchedules.teamId, input.teamId), ne(teamSchedules.status, "ended")))
      .orderBy(asc(teamSchedules.createdAt), asc(teamSchedules.id)).limit(LIMITS.schedulesPerTeam);
    const now = Date.now();
    const previews = rows.map(row => ({ ...row, occurrences: nextOccurrences(row, now) }));
    const dates = [...new Set(previews.flatMap(row => row.occurrences.map(o => o.date)))];
    const published = rows.length && dates.length ? await ctx.db.select({ id: cleanups.id, scheduleId: cleanups.scheduleId, date: cleanups.occurrenceDate, status: cleanups.status, startsAt: cleanups.startsAt })
      .from(cleanups).where(and(inArray(cleanups.scheduleId, rows.map(row => row.id)), inArray(cleanups.occurrenceDate, dates))) : [];
    return previews.map(row => ({ ...row, occurrences: row.occurrences.map(o => ({ ...o, publishable: o.startsAt <= now + 180 * 86400000, cleanup: published.find(c => c.scheduleId === row.id && c.date === o.date) ?? null })) }));
  }),

  create: protectedProcedure.input(template.extend({ teamId: id, clientId: z.string().min(8).max(64) })).mutation(async ({ ctx, input }) => {
    await assertTeamOrganizer(ctx.db, input.teamId, ctx.user.id);
    validate(input);
    const scheduleId = nanoid();
    await ctx.db.run(sql`INSERT INTO team_schedules
      (id, team_id, created_by, client_id, title, description, meeting_point, lat, lng, frequency, weekday, week_of_month, time, start_date, end_date)
      SELECT ${scheduleId}, ${input.teamId}, ${ctx.user.id}, ${input.clientId}, ${input.title}, ${input.description}, ${input.meetingPoint},
      ${input.lat}, ${input.lng}, ${input.frequency}, ${input.weekday}, ${input.weekOfMonth}, ${input.time}, ${input.startDate}, ${input.endDate}
      WHERE ${organizerGuard(input.teamId, ctx.user.id)} AND
      (SELECT COUNT(*) FROM team_schedules WHERE team_id = ${input.teamId} AND status != 'ended') < ${LIMITS.schedulesPerTeam}
      ON CONFLICT(created_by, client_id) DO NOTHING`);
    const [created] = await ctx.db.select({ id: teamSchedules.id, teamId: teamSchedules.teamId }).from(teamSchedules)
      .where(and(eq(teamSchedules.createdBy, ctx.user.id), eq(teamSchedules.clientId, input.clientId)));
    if (!created) { await assertTeamOrganizer(ctx.db, input.teamId, ctx.user.id); fail("TOO_MANY_REQUESTS", "schedule_limit"); }
    if (created.teamId !== input.teamId) fail("CONFLICT", "schedule_changed");
    return { id: created.id };
  }),

  update: protectedProcedure.input(template.extend({ id, version })).mutation(async ({ ctx, input }) => {
    const schedule = await load(ctx.db, input.id);
    await assertTeamOrganizer(ctx.db, schedule.teamId, ctx.user.id);
    validate(input);
    const { id: scheduleId, version: expected, ...values } = input;
    const result = await ctx.db.update(teamSchedules).set({ ...values, version: sql`${teamSchedules.version} + 1`, updatedAt: new Date() })
      .where(and(eq(teamSchedules.id, scheduleId), eq(teamSchedules.version, expected), ne(teamSchedules.status, "ended"), organizerGuard(schedule.teamId, ctx.user.id))).returning({ id: teamSchedules.id });
    if (!result.length) fail("CONFLICT", "schedule_changed");
    return { ok: true };
  }),

  setStatus: protectedProcedure.input(z.object({ id, version, status: z.enum(["active", "paused", "ended"]) })).mutation(async ({ ctx, input }) => {
    const schedule = await load(ctx.db, input.id);
    await assertTeamOrganizer(ctx.db, schedule.teamId, ctx.user.id);
    const result = await ctx.db.update(teamSchedules).set({ status: input.status, version: sql`${teamSchedules.version} + 1`, updatedAt: new Date() })
      .where(and(eq(teamSchedules.id, input.id), eq(teamSchedules.version, input.version), ne(teamSchedules.status, "ended"), organizerGuard(schedule.teamId, ctx.user.id))).returning({ id: teamSchedules.id });
    if (!result.length) fail("CONFLICT", "schedule_changed");
    return { ok: true };
  }),

  publish: protectedProcedure.input(z.object({ id, version, date })).mutation(async ({ ctx, input }) => {
    const schedule = await load(ctx.db, input.id);
    await assertTeamOrganizer(ctx.db, schedule.teamId, ctx.user.id);
    // A date is immutable once published, including cancelled events. Retries return it.
    const existing = async () => (await ctx.db.select({ id: cleanups.id }).from(cleanups)
      .where(and(eq(cleanups.scheduleId, input.id), eq(cleanups.occurrenceDate, input.date))))[0];
    const prior = await existing();
    if (prior) return prior;
    if (schedule.status !== "active" || schedule.version !== input.version) fail("CONFLICT", "schedule_changed");
    const startsAt = occurrenceOn(schedule, input.date);
    if (startsAt === null || startsAt <= Date.now() || startsAt > Date.now() + 180 * 86400000) fail("BAD_REQUEST", "schedule_date_invalid");
    const cleanupId = nanoid();
    await ctx.db.$client.batch([
      ctx.db.$client.prepare(`INSERT INTO cleanups
        (id, organizer_id, team_id, community_id, schedule_id, occurrence_date, title, description, lat, lng, starts_at)
        SELECT ?, ?, s.team_id, ?, s.id, ?, s.title, ?, s.lat, s.lng, ? FROM team_schedules s
        WHERE s.id = ? AND s.version = ? AND s.status = 'active'
        AND EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id = t.id WHERE t.id = s.team_id AND m.user_id = ?
          AND m.status = 'active' AND (t.owner_id = ? OR m.role = 'organizer'))
        AND (SELECT COUNT(*) FROM cleanups WHERE organizer_id = ? AND status IN ('planned','active')) < ?
        ON CONFLICT(schedule_id, occurrence_date) DO NOTHING`)
        .bind(cleanupId, ctx.user.id, communeAt(schedule).slug, input.date, `Pwen rankont: ${schedule.meetingPoint}\n\n${schedule.description}`.trim(), startsAt,
          schedule.id, input.version, ctx.user.id, ctx.user.id, ctx.user.id, LIMITS.openCleanupsPerOrganizer),
      ctx.db.$client.prepare(`INSERT INTO cleanup_participants (cleanup_id, user_id)
        SELECT ?, ? WHERE EXISTS (SELECT 1 FROM cleanups WHERE id = ?)`).bind(cleanupId, ctx.user.id, cleanupId),
    ]);
    const created = await existing();
    if (created) return created;
    await assertTeamOrganizer(ctx.db, schedule.teamId, ctx.user.id);
    const fresh = await load(ctx.db, input.id);
    if (fresh.status !== 'active' || fresh.version !== input.version) fail("CONFLICT", "schedule_changed");
    fail("TOO_MANY_REQUESTS", "cleanup_limit");
  }),
});
