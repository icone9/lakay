import { teamMembers, teams, type Db } from "@lakay/db";
import { and, eq } from "drizzle-orm";
import { fail } from "../lib/trpc";

export async function loadTeam(db: Db, id: string) {
  const [team] = await db.select().from(teams).where(eq(teams.id, id));
  if (!team) fail("NOT_FOUND", "not_found");
  return team;
}

export async function assertTeamOrganizer(db: Db, id: string, userId: string) {
  const team = await loadTeam(db, id);
  const [member] = await db.select().from(teamMembers)
    .where(and(eq(teamMembers.teamId, id), eq(teamMembers.userId, userId), eq(teamMembers.status, "active")));
  if (!member || (team.ownerId !== userId && member.role !== "organizer")) fail("FORBIDDEN", "team_organizer_only");
  return team;
}
