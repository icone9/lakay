import { cleanups, reports, teamMembers, teams } from "@lakay/db";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { invitationRoutes } from "./invitations";
import type { Services } from "./lib/context";
import { testKit, type TestKit } from "./test-kit";

const SITE = { lat: 18.5446, lng: -72.3029 };
let kit: TestKit;
beforeEach(async () => { kit = await testKit(); });
async function setup() {
  const owner = await kit.makeUser("owner"); const member = await kit.makeUser("member"); const outsider = await kit.makeUser("outsider");
  const { id } = await kit.as(owner).teams.create({ name: "Vwazen Delmas", communityId: "delmas", clientId: "create-team-1" });
  const get = (user = owner) => kit.as(user).teams.get({ id, accountId: user.id });
  const roster = async () => (await kit.as(owner).teams.members({ id, accountId: owner.id })).items;
  const membership = async (user = member) => (await roster()).find(m => m.userId === user.id)!;
  const create = (user = owner, reportId?: string) => kit.as(user).cleanups.create({ ...SITE, title: "Netwayaj ekip", startsAt: Date.now() + 3600000, teamId: id, reportId });
  return { id, owner, member, outsider, get, roster, membership, create };
}

describe("neighborhood teams", () => {
  it("creates an owner membership atomically and safely retries the same creation", async () => {
    const { id, owner, get } = await setup();
    const retry = await kit.as(owner).teams.create({ name: "Changed on retry", communityId: "delmas", clientId: "create-team-1" });
    expect(retry.id).toBe(id); expect((await get()).name).toBe("Vwazen Delmas");
    expect((await get()).viewer).toMatchObject({ member: true, isOwner: true, role: "owner", canOrganize: true });
    expect((await get()).members).toBe(1);
    await expect(kit.as(null).teams.create({ name: "Public", communityId: "delmas", clientId: "anonymous" })).rejects.toThrow("Sign in required");
    await expect(kit.as({ ...owner, name: "" }).teams.create({ name: "Public", communityId: "delmas", clientId: "incomplete" })).rejects.toThrow("team_profile_required");
    await expect(kit.as(owner).teams.create({ name: "Public", communityId: "missing", clientId: "bad-community" })).rejects.toThrow("team_community_invalid");
  });

  it("joins and leaves idempotently without attending events or granting points/reminders", async () => {
    const { id, member, get, create } = await setup(); const event = await create();
    await kit.as(member).teams.join({ id }); await kit.as(member).teams.join({ id });
    expect((await get(member)).members).toBe(2);
    expect((await get(member)).viewer.role).toBe("member");
    expect(await kit.as(member).cleanups.mineUpcoming({ accountId: member.id })).toEqual([]);
    expect((await kit.as(member).cleanups.get(event)).viewer.joined).toBe(false);
    expect((await kit.as(member).me.get()).points).toBe(0);
    await kit.as(member).teams.leave({ id }); await kit.as(member).teams.leave({ id });
    expect((await get(member)).viewer.member).toBe(false);
  });

  it("restricts team cleanup creation to active organizers and preserves report state on failure", async () => {
    const { id, owner, member, outsider, membership, create } = await setup();
    const r = await kit.as(outsider).reports.create({ ...SITE, clientId: "team-report", photoId: await kit.makePhoto(outsider.id), category: "plastic", severity: "large" });
    await kit.as(member).teams.join({ id });
    await expect(create(member, r.id!)).rejects.toThrow("team_organizer_only");
    expect((await kit.db.select().from(reports).where(eq(reports.id, r.id!)))[0]?.status).toBe("open");
    const m = await membership();
    await expect(kit.as(member).teams.manageMember({ id, membershipId: m.id, version: m.version, action: "organizer" })).rejects.toThrow("team_owner_only");
    await kit.as(owner).teams.manageMember({ id, membershipId: m.id, version: m.version, action: "organizer" });
    const event = await create(member, r.id!);
    const detail = await kit.as(member).cleanups.get(event);
    expect(detail.team).toEqual({ id, name: "Vwazen Delmas" }); expect(detail.viewer.isOrganizer).toBe(true);
    expect(detail.participants.map(p => p.userId)).toEqual([member.id]);
    expect((await kit.db.select().from(reports).where(eq(reports.id, r.id!)))[0]?.status).toBe("planned");
    // Team ownership does not give control over somebody else's cleanup.
    await expect(kit.as(owner).cleanups.cancel(event)).rejects.toThrow("organizer_only");
    await kit.as(member).teams.leave({ id });
    await expect(create(member)).rejects.toThrow("team_organizer_only");
    await kit.as(member).cleanups.cancel(event);
  });

  it("requires an ownership transfer before leaving and rejects stale owner actions", async () => {
    const { id, owner, member, membership, get } = await setup();
    await kit.as(member).teams.join({ id });
    await expect(kit.as(owner).teams.leave({ id })).rejects.toThrow("team_owner_cannot_leave");
    const team = await get(); const m = await membership();
    await kit.as(owner).teams.transfer({ id, version: team.version, membershipId: m.id });
    expect((await get(member)).viewer.isOwner).toBe(true);
    await expect(kit.as(owner).teams.update({ id, version: team.version, name: "Bad edit", description: "" })).rejects.toThrow("team_owner_only");
    await kit.as(owner).teams.leave({ id });
    expect((await get()).viewer.member).toBe(false);
    expect((await get(member)).members).toBe(1);
  });

  it("keeps an active owner when transfer races a voluntary departure", async () => {
    const { id, owner, member, membership, get } = await setup();
    await kit.as(member).teams.join({ id }); const m = await membership();
    await Promise.allSettled([kit.as(owner).teams.transfer({ id, version: 1, membershipId: m.id }), kit.as(member).teams.leave({ id })]);
    const team = await get(); const rows = await kit.db.select().from(teamMembers).where(and(eq(teamMembers.teamId, id), eq(teamMembers.userId, team.ownerId)));
    expect(rows[0]?.status).toBe("active");
  });

  it("blocks removed members from bypassing removal and invalidates stale membership actions after rejoining", async () => {
    const { id, owner, member, membership, get } = await setup();
    await kit.as(member).teams.join({ id }); const first = await membership();
    await kit.as(owner).teams.manageMember({ id, membershipId: first.id, version: first.version, action: "remove" });
    await kit.as(member).teams.leave({ id });
    await expect(kit.as(member).teams.join({ id })).rejects.toThrow("team_member_removed");
    expect((await get(member)).viewer.removed).toBe(true);
    await expect(kit.as(member).teams.members({ id, accountId: member.id, status: "removed" })).rejects.toThrow("team_owner_only");
    const removed = (await kit.as(owner).teams.members({ id, accountId: owner.id, status: "removed" })).items[0]!;
    await kit.as(owner).teams.manageMember({ id, membershipId: removed.id, version: removed.version, action: "allow" });
    expect((await get(member)).viewer.member).toBe(false);
    await kit.as(member).teams.join({ id }); expect((await membership()).id).not.toBe(first.id);
    await expect(kit.as(owner).teams.manageMember({ id, membershipId: first.id, version: first.version, action: "organizer" })).rejects.toThrow("team_changed");
  });

  it("guards edits and account-specific data, and exposes no private contact details", async () => {
    const { id, owner, member, get } = await setup();
    await kit.as(owner).teams.update({ id, version: 1, name: "Nouvo non ekip", description: "Nou chak semèn" });
    await expect(kit.as(owner).teams.update({ id, version: 1, name: "Old tab edit", description: "" })).rejects.toThrow("team_changed");
    expect((await get()).name).toBe("Nouvo non ekip");
    await expect(kit.as(member).teams.mine({ accountId: owner.id })).rejects.toThrow("forbidden");
    await expect(kit.as(null).teams.get({ id, accountId: owner.id })).rejects.toThrow("forbidden");
    await expect(kit.as(member).teams.members({ id, accountId: owner.id })).rejects.toThrow("forbidden");
    const publicTeam = await kit.as(null).teams.get({ id, accountId: null });
    const publicRoster = await kit.as(null).teams.members({ id, accountId: null });
    expect(JSON.stringify([publicTeam, publicRoster])).not.toMatch(/email|phoneNumber|clientId|createdBy/);
  });

  it("paginates tied timestamps and filters the directory and team events correctly", async () => {
    const { id, owner, get } = await setup();
    const time = new Date();
    const members = await Promise.all(Array.from({ length: 22 }, (_, n) => kit.makeUser(`neighbor${n}`)));
    const memberships = members.map(user => kit.db.insert(teamMembers).values({ teamId: id, userId: user.id, joinedAt: time }));
    await kit.db.batch([memberships[0]!, ...memberships.slice(1)]);
    const first = await kit.as(null).teams.members({ id, accountId: null });
    const second = await kit.as(null).teams.members({ id, accountId: null, cursor: first.nextCursor! });
    expect(new Set([...first.items, ...second.items].map(m => m.userId)).size).toBe(23);
    expect(second.nextCursor).toBeNull();
    const events = Array.from({ length: 22 }, (_, n) => kit.db.insert(cleanups).values({ title: `Upcoming ${n}`, organizerId: owner.id, teamId: id, ...SITE, startsAt: time }));
    await kit.db.batch([events[0]!, ...events.slice(1)]);
    await kit.db.insert(cleanups).values({ title: "Verified event", organizerId: owner.id, teamId: id, ...SITE, startsAt: time, status: "verified", bagsCollected: 12 });
    const a = await kit.as(null).teams.cleanups({ id, scope: "upcoming" });
    const b = await kit.as(null).teams.cleanups({ id, scope: "upcoming", cursor: a.nextCursor! });
    expect(new Set([...a.items, ...b.items].map(c => c.id)).size).toBe(22);
    expect((await kit.as(null).teams.cleanups({ id, scope: "past" })).items).toHaveLength(1);
    expect(await get()).toMatchObject({ verified: 1, bags: 12 });
    expect((await kit.as(null).teams.list({ communityId: "delmas" })).items.map(t => t.id)).toContain(id);
    expect((await kit.as(null).teams.list({ communityId: "carrefour" })).items).toHaveLength(0);
  });

  it("enforces ownership limits without partial memberships", async () => {
    const { owner } = await setup();
    for (let n = 1; n < 10; n++) await kit.as(owner).teams.create({ name: `Team ${n}`, communityId: "delmas", clientId: `limit-team-${n}` });
    await expect(kit.as(owner).teams.create({ name: "Eleventh", communityId: "delmas", clientId: "limit-team-extra" })).rejects.toThrow("team_limit");
    expect(await kit.as(owner).teams.mine({ accountId: owner.id })).toHaveLength(10);
    expect(await kit.db.select().from(teams)).toHaveLength(10);
  });

  it("serves safe public invitation links without adding members", async () => {
    const { id, owner, get } = await setup();
    await kit.as(owner).teams.update({ id, version: 1, name: "<script>alert(1)</script>", description: 'A <img src=x onerror="bad()">' });
    const app = invitationRoutes(() => ({ db: kit.db, config: { NODE_ENV: "test", APP_URL: "http://t", WEB_APP_URL: "https://app.test", AUTH_SECRET: "x" } }) as Services);
    const result = await app.request(`http://t/team/${id}`); const html = await result.text();
    expect(result.status).toBe(200); expect(html).not.toContain("<script>"); expect(html).not.toContain("<img");
    expect(html).toContain(`lakay://teams/${id}`); expect(html).toContain(`https://app.test/teams/${id}`);
    expect((await get()).members).toBe(1);
    expect((await app.request("http://t/team/missing")).status).toBe(404);
  });
});
