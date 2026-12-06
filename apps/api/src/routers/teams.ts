import { cleanupParticipants, cleanups, communities, teamMembers, teams, users } from "@lakay/db";
import { LIMITS } from "@lakay/db/rules";
import { and, asc, count, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { loadTeam } from "../services/teams";

const id = z.string().min(1).max(64);
const teamInput = { id };
const accountId = z.string().nullable();
const version = z.number().int().positive();
const fields = { id: teams.id, name: teams.name, description: teams.description, communityId: teams.communityId, ownerId: teams.ownerId, version: teams.version, createdAt: teams.createdAt };
const memberCount = sql<number>`(SELECT COUNT(*) FROM team_members WHERE team_id = ${teams.id} AND status = 'active')`;
const verifiedCount = sql<number>`(SELECT COUNT(*) FROM cleanups WHERE team_id = ${teams.id} AND status = 'verified')`;
const bags = sql<number>`COALESCE((SELECT SUM(bags_collected) FROM cleanups WHERE team_id = ${teams.id} AND status = 'verified'), 0)`;
const memberAction = z.object({ ...teamInput, membershipId: id, version, action: z.enum(["member", "organizer", "remove", "allow"]) });

export const teamsRouter = router({
  create: protectedProcedure.input(z.object({ name: z.string().trim().min(3).max(80), description: z.string().trim().max(500).default(""), communityId: id, clientId: z.string().min(8).max(64) }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db.select({ id: teams.id }).from(teams).where(and(eq(teams.createdBy, ctx.user.id), eq(teams.clientId, input.clientId)));
      if (existing) return existing;
      if (!ctx.user.name.trim() || !ctx.user.communityId) fail("BAD_REQUEST", "team_profile_required");
      const [community] = await ctx.db.select({ id: communities.id }).from(communities).where(eq(communities.id, input.communityId));
      if (!community) fail("BAD_REQUEST", "team_community_invalid");
      const teamId = nanoid();
      // D1 commits the team and its owner membership together. Retries reuse clientId.
      await ctx.db.$client.batch([
        ctx.db.$client.prepare(`INSERT INTO teams (id, name, description, community_id, owner_id, created_by, client_id)
          SELECT ?, ?, ?, ?, ?, ?, ? WHERE
          (SELECT COUNT(*) FROM teams WHERE owner_id = ?) < ? AND
          (SELECT COUNT(*) FROM team_members WHERE user_id = ? AND status = 'active') < ?
          ON CONFLICT(created_by, client_id) DO NOTHING`).bind(teamId, input.name, input.description, input.communityId, ctx.user.id, ctx.user.id, input.clientId, ctx.user.id, LIMITS.teamsOwned, ctx.user.id, LIMITS.teamsJoined),
        ctx.db.$client.prepare(`INSERT INTO team_members (id, team_id, user_id, role)
          SELECT ?, ?, ?, 'organizer' WHERE EXISTS (SELECT 1 FROM teams WHERE id = ?)`).bind(nanoid(), teamId, ctx.user.id, teamId),
      ]);
      const [created] = await ctx.db.select({ id: teams.id }).from(teams).where(and(eq(teams.createdBy, ctx.user.id), eq(teams.clientId, input.clientId)));
      if (!created) fail("TOO_MANY_REQUESTS", "team_limit");
      return created;
    }),

  list: publicProcedure.input(z.object({ communityId: id.optional(), cursor: z.object({ createdAt: z.number().int(), id }).optional() }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.select({ ...fields, communityName: communities.name, members: memberCount, verified: verifiedCount }).from(teams)
        .innerJoin(communities, eq(communities.id, teams.communityId))
        .where(and(input.communityId ? eq(teams.communityId, input.communityId) : undefined, input.cursor ? or(
          lt(teams.createdAt, new Date(input.cursor.createdAt)), and(eq(teams.createdAt, new Date(input.cursor.createdAt)), lt(teams.id, input.cursor.id)),
        ) : undefined)).orderBy(desc(teams.createdAt), desc(teams.id)).limit(21);
      const items = rows.slice(0, 20); const last = items.at(-1);
      return { items, nextCursor: rows.length > 20 && last ? { createdAt: last.createdAt.getTime(), id: last.id } : null };
    }),

  mine: protectedProcedure.input(z.object({ accountId: id })).query(({ ctx, input }) => {
    if (input.accountId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    return ctx.db.select({ ...fields, communityName: communities.name, members: memberCount, verified: verifiedCount,
      role: sql<"owner" | "organizer" | "member">`CASE WHEN ${teams.ownerId} = ${ctx.user.id} THEN 'owner' ELSE ${teamMembers.role} END`,
    }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId)).innerJoin(communities, eq(communities.id, teams.communityId))
      .where(and(eq(teamMembers.userId, ctx.user.id), eq(teamMembers.status, "active"))).orderBy(asc(teams.name), asc(teams.id)).limit(LIMITS.teamsJoined);
  }),

  get: publicProcedure.input(z.object({ ...teamInput, accountId })).query(async ({ ctx, input }) => {
    const viewer = await ctx.getUser();
    if ((viewer?.id ?? null) !== input.accountId) fail("FORBIDDEN", "forbidden");
    const [team] = await ctx.db.select({ ...fields, communityName: communities.name, ownerName: users.name, members: memberCount, verified: verifiedCount, bags })
      .from(teams).innerJoin(communities, eq(communities.id, teams.communityId)).innerJoin(users, eq(users.id, teams.ownerId)).where(eq(teams.id, input.id));
    if (!team) fail("NOT_FOUND", "not_found");
    const [member] = viewer ? await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, input.id), eq(teamMembers.userId, viewer.id))) : [];
    const active = member?.status === "active";
    const owner = active && viewer?.id === team.ownerId;
    return { ...team, viewer: {
      signedIn: Boolean(viewer), needsOnboarding: Boolean(viewer && (!viewer.name.trim() || !viewer.communityId)),
      member: Boolean(active), removed: member?.status === "removed", isOwner: owner,
      role: active ? owner ? "owner" as const : member.role : null,
      canOrganize: active && (owner || member.role === "organizer"),
    } };
  }),

  join: protectedProcedure.input(z.object(teamInput)).mutation(async ({ ctx, input }) => {
    await loadTeam(ctx.db, input.id);
    if (!ctx.user.name.trim() || !ctx.user.communityId) fail("BAD_REQUEST", "team_profile_required");
    await ctx.db.run(sql`INSERT INTO team_members (id, team_id, user_id)
      SELECT ${nanoid()}, ${input.id}, ${ctx.user.id} WHERE
      (SELECT COUNT(*) FROM team_members WHERE user_id = ${ctx.user.id} AND status = 'active') < ${LIMITS.teamsJoined} AND
      (SELECT COUNT(*) FROM team_members WHERE team_id = ${input.id} AND status = 'active') < ${LIMITS.membersPerTeam}
      ON CONFLICT(team_id, user_id) DO NOTHING`);
    const [member] = await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, input.id), eq(teamMembers.userId, ctx.user.id)));
    if (member?.status === "removed") fail("FORBIDDEN", "team_member_removed");
    if (!member) fail("TOO_MANY_REQUESTS", "team_membership_limit");
    return { ok: true };
  }),

  leave: protectedProcedure.input(z.object(teamInput)).mutation(async ({ ctx, input }) => {
    const team = await loadTeam(ctx.db, input.id);
    if (team.ownerId === ctx.user.id) fail("BAD_REQUEST", "team_owner_cannot_leave");
    await ctx.db.delete(teamMembers).where(and(eq(teamMembers.teamId, input.id), eq(teamMembers.userId, ctx.user.id), eq(teamMembers.status, "active"),
      sql`EXISTS (SELECT 1 FROM teams WHERE id = ${input.id} AND owner_id != ${ctx.user.id})`));
    if ((await loadTeam(ctx.db, input.id)).ownerId === ctx.user.id) fail("CONFLICT", "team_owner_cannot_leave");
    return { ok: true };
  }),

  update: protectedProcedure.input(z.object({ ...teamInput, version, name: z.string().trim().min(3).max(80), description: z.string().trim().max(500) }))
    .mutation(async ({ ctx, input }) => {
      const team = await loadTeam(ctx.db, input.id);
      if (team.ownerId !== ctx.user.id) fail("FORBIDDEN", "team_owner_only");
      const rows = await ctx.db.update(teams).set({ name: input.name, description: input.description, version: sql`${teams.version} + 1`, updatedAt: new Date() })
        .where(and(eq(teams.id, input.id), eq(teams.ownerId, ctx.user.id), eq(teams.version, input.version))).returning({ id: teams.id });
      if (!rows.length) fail("CONFLICT", "team_changed");
      return { ok: true };
    }),

  manageMember: protectedProcedure.input(memberAction).mutation(async ({ ctx, input }) => {
    const team = await loadTeam(ctx.db, input.id);
    if (team.ownerId !== ctx.user.id) fail("FORBIDDEN", "team_owner_only");
    const [member] = await ctx.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.id, input.membershipId)));
    if (!member || member.version !== input.version) fail("CONFLICT", "team_changed");
    if (member.userId === team.ownerId) fail("BAD_REQUEST", "team_target_invalid");
    const guard = and(eq(teamMembers.id, member.id), eq(teamMembers.version, input.version),
      sql`EXISTS (SELECT 1 FROM teams WHERE id = ${team.id} AND owner_id = ${ctx.user.id} AND owner_id != ${member.userId})`);
    if (input.action === "allow") {
      const rows = await ctx.db.delete(teamMembers).where(and(guard, eq(teamMembers.status, "removed"))).returning({ id: teamMembers.id });
      if (!rows.length) fail("CONFLICT", "team_changed");
    } else {
      const role = input.action === "remove" ? "member" : input.action;
      if (role === "organizer") {
        const [target] = await ctx.db.select({ banned: users.banned }).from(users).where(eq(users.id, member.userId));
        if (!target || target.banned) fail("BAD_REQUEST", "team_target_invalid");
      }
      const rows = await ctx.db.update(teamMembers).set({ role, status: input.action === "remove" ? "removed" : "active", version: sql`${teamMembers.version} + 1` })
        .where(and(guard, eq(teamMembers.status, "active"))).returning({ id: teamMembers.id });
      if (!rows.length) fail("CONFLICT", "team_changed");
    }
    return { ok: true };
  }),

  transfer: protectedProcedure.input(z.object({ ...teamInput, version, membershipId: id })).mutation(async ({ ctx, input }) => {
    const team = await loadTeam(ctx.db, input.id);
    if (team.ownerId !== ctx.user.id) fail("FORBIDDEN", "team_owner_only");
    const [target] = await ctx.db.select({ userId: teamMembers.userId }).from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId))
      .where(and(eq(teamMembers.id, input.membershipId), eq(teamMembers.teamId, team.id), eq(teamMembers.status, "active"), eq(users.banned, false)));
    if (!target || target.userId === ctx.user.id) fail("BAD_REQUEST", "team_target_invalid");
    const rows = await ctx.db.update(teams).set({ ownerId: target.userId, version: sql`${teams.version} + 1`, updatedAt: new Date() })
      .where(and(eq(teams.id, team.id), eq(teams.ownerId, ctx.user.id), eq(teams.version, input.version),
        sql`EXISTS (SELECT 1 FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.id = ${input.membershipId} AND m.team_id = ${team.id} AND m.status = 'active' AND u.banned = 0)`,
        sql`(SELECT COUNT(*) FROM teams WHERE owner_id = ${target.userId}) < ${LIMITS.teamsOwned}`,
      )).returning({ id: teams.id });
    if (!rows.length) fail("CONFLICT", "team_changed");
    return { ok: true };
  }),

  members: publicProcedure.input(z.object({ ...teamInput, accountId, status: z.enum(["active", "removed"]).default("active"), cursor: z.object({ joinedAt: z.number().int(), userId: id }).optional() }))
    .query(async ({ ctx, input }) => {
      const viewer = await ctx.getUser();
      if ((viewer?.id ?? null) !== input.accountId) fail("FORBIDDEN", "forbidden");
      const team = await loadTeam(ctx.db, input.id);
      if (input.status === "removed" && viewer?.id !== team.ownerId) fail("FORBIDDEN", "team_owner_only");
      const rows = await ctx.db.select({ id: teamMembers.id, userId: teamMembers.userId, name: users.name, version: teamMembers.version, joinedAt: teamMembers.joinedAt, status: teamMembers.status,
        role: sql<"owner" | "member" | "organizer">`CASE WHEN ${teamMembers.userId} = ${team.ownerId} THEN 'owner' ELSE ${teamMembers.role} END`,
      }).from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId)).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.status, input.status), input.cursor ? or(
        gt(teamMembers.joinedAt, new Date(input.cursor.joinedAt)), and(eq(teamMembers.joinedAt, new Date(input.cursor.joinedAt)), gt(teamMembers.userId, input.cursor.userId)),
      ) : undefined)).orderBy(asc(teamMembers.joinedAt), asc(teamMembers.userId)).limit(21);
      const items = rows.slice(0, 20); const last = items.at(-1);
      return { items, nextCursor: rows.length > 20 && last ? { joinedAt: last.joinedAt.getTime(), userId: last.userId } : null };
    }),

  cleanups: publicProcedure.input(z.object({ ...teamInput, scope: z.enum(["upcoming", "past"]), cursor: z.object({ startsAt: z.number().int(), id }).optional() }))
    .query(async ({ ctx, input }) => {
      await loadTeam(ctx.db, input.id);
      const upcoming = input.scope === "upcoming";
      const rows = await ctx.db.select({ id: cleanups.id, title: cleanups.title, status: cleanups.status, startsAt: cleanups.startsAt, bags: cleanups.bagsCollected, organizerName: users.name, participants: count(cleanupParticipants.userId) })
        .from(cleanups).innerJoin(users, eq(users.id, cleanups.organizerId)).leftJoin(cleanupParticipants, eq(cleanupParticipants.cleanupId, cleanups.id))
        .where(and(eq(cleanups.teamId, input.id), inArray(cleanups.status, upcoming ? ["planned", "active"] : ["submitted", "verified", "cancelled", "rejected"]), input.cursor ? or(
          upcoming ? gt(cleanups.startsAt, new Date(input.cursor.startsAt)) : lt(cleanups.startsAt, new Date(input.cursor.startsAt)),
          and(eq(cleanups.startsAt, new Date(input.cursor.startsAt)), upcoming ? gt(cleanups.id, input.cursor.id) : lt(cleanups.id, input.cursor.id)),
        ) : undefined)).groupBy(cleanups.id).orderBy(upcoming ? asc(cleanups.startsAt) : desc(cleanups.startsAt), upcoming ? asc(cleanups.id) : desc(cleanups.id)).limit(21);
      const items = rows.slice(0, 20); const last = items.at(-1);
      return { items, nextCursor: rows.length > 20 && last ? { startsAt: last.startsAt.getTime(), id: last.id } : null };
    }),
});
