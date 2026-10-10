import {
  cleanups,
  photos,
  SITE_CHECK_RESULTS,
  SITE_KINDS,
  SITE_STAGES,
  siteCaretakers,
  siteChecks,
  sites,
  users,
  type Db,
  type Site,
} from "@lakay/db";
import { communeAt } from "@lakay/db/places";
import { boundingBox, distanceM, haitiDayStart, LIMITS } from "@lakay/db/rules";
import { and, count, countDistinct, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import type { Context } from "../lib/context";
import { bounds, inHaiti, latLng } from "../lib/geo";
import { adminProcedure, fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { assertPhotoUsable } from "../services/photos";
import { award, countToday } from "../services/points";
import { communitiesOf } from "../services/verify";

const name = z.string().trim().min(3).max(60);
const schedule = z.string().trim().max(120);
const note = z.string().trim().max(280);

const listColumns = {
  id: sites.id,
  kind: sites.kind,
  name: sites.name,
  lat: sites.lat,
  lng: sites.lng,
  stage: sites.stage,
  condition: sites.condition,
  verifiedAt: sites.verifiedAt,
  lastCheckedAt: sites.lastCheckedAt,
  communityId: sites.communityId,
};

async function loadSite(db: Db, id: string): Promise<Site> {
  const [site] = await db.select().from(sites).where(eq(sites.id, id));
  if (!site || site.stage === "removed") fail("NOT_FOUND", "not_found");
  return site;
}

async function caretakerCounts(db: Db, ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ siteId: siteCaretakers.siteId, n: count() })
    .from(siteCaretakers)
    .where(inArray(siteCaretakers.siteId, ids))
    .groupBy(siteCaretakers.siteId);
  return new Map(rows.map((r) => [r.siteId, r.n]));
}

async function isCaretaker(db: Db, siteId: string, userId: string) {
  const [row] = await db
    .select({ userId: siteCaretakers.userId })
    .from(siteCaretakers)
    .where(and(eq(siteCaretakers.siteId, siteId), eq(siteCaretakers.userId, userId)));
  return Boolean(row);
}

/**
 * Verifies an active site once enough people besides its creator have stood there and
 * said it works. Safe to call after every check.
 */
export async function tryVerifySite(db: Db, siteId: string, now = new Date()): Promise<boolean> {
  const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
  if (!site || site.stage !== "active" || site.verifiedAt) return false;

  const [row] = await db
    .select({ n: countDistinct(siteChecks.userId) })
    .from(siteChecks)
    .where(
      and(
        eq(siteChecks.siteId, siteId),
        inArray(siteChecks.result, ["setup", "ok"]),
        ne(siteChecks.userId, site.createdBy),
      ),
    );
  if ((row?.n ?? 0) < LIMITS.siteChecksToVerify) return false;
  return verifySite(db, siteId, now);
}

/**
 * Marks a site verified and pays whoever proposed it and whoever set it up. The
 * conditional UPDATE means only one of two racing requests pays; `award` is idempotent.
 */
export async function verifySite(db: Db, siteId: string, now = new Date()): Promise<boolean> {
  const [site] = await db
    .update(sites)
    .set({ verifiedAt: now })
    .where(and(eq(sites.id, siteId), eq(sites.stage, "active"), isNull(sites.verifiedAt)))
    .returning();
  if (!site) return false;

  const builders = [...new Set([site.createdBy, site.activatedBy].filter((u): u is string => Boolean(u)))];
  const communityOf = await communitiesOf(db, builders);
  for (const userId of builders) {
    await award(db, { userId, communityId: communityOf.get(userId) ?? null, reason: "siteAdded", sourceId: siteId });
  }
  return true;
}

function withPhoto<T extends { photoKey: string | null }>(ctx: Context, row: T) {
  const { photoKey, ...rest } = row;
  return { ...rest, photoUrl: photoKey ? mediaUrl(ctx.config, photoKey) : null };
}

export const sitesRouter = router({
  /**
   * Propose a place trash could go, or add one that already exists. Either way the
   * person is standing there: the location is their GPS and the proof is a fresh photo.
   */
  create: protectedProcedure
    .input(
      z.object({
        photoId: z.string(),
        ...latLng,
        kind: z.enum(SITE_KINDS),
        name,
        schedule: schedule.optional(),
        note: note.optional(),
        /** True when the place is already in use, false for a spot that could work. */
        existing: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, user } = ctx;
      if (!inHaiti(input.lat, input.lng)) fail("BAD_REQUEST", "outside_haiti");

      const [today] = await db
        .select({ n: count() })
        .from(sites)
        .where(and(eq(sites.createdBy, user.id), gte(sites.createdAt, new Date(haitiDayStart()))));
      if ((today?.n ?? 0) >= LIMITS.sitesPerDay) fail("TOO_MANY_REQUESTS", "site_limit");

      const box = boundingBox(input, LIMITS.duplicateSiteRadiusM);
      const nearby = await db
        .select({ id: sites.id, lat: sites.lat, lng: sites.lng })
        .from(sites)
        .where(
          and(
            eq(sites.kind, input.kind),
            ne(sites.stage, "removed"),
            gte(sites.lat, box.minLat),
            lte(sites.lat, box.maxLat),
            gte(sites.lng, box.minLng),
            lte(sites.lng, box.maxLng),
          ),
        );
      const duplicate = nearby.find((s) => distanceM(s, input) <= LIMITS.duplicateSiteRadiusM);
      if (duplicate) return { id: null, duplicateOf: duplicate.id };

      await assertPhotoUsable(db, user.id, input.photoId);

      const now = new Date();
      const [site] = await db
        .insert(sites)
        .values({
          createdBy: user.id,
          communityId: communeAt(input).slug,
          kind: input.kind,
          name: input.name,
          schedule: input.schedule || null,
          note: input.note || null,
          photoId: input.photoId,
          lat: input.lat,
          lng: input.lng,
          stage: input.existing ? "active" : "proposed",
          activatedBy: input.existing ? user.id : null,
          activatedAt: input.existing ? now : null,
          lastCheckedAt: now,
        })
        .returning({ id: sites.id });
      await db.insert(siteCaretakers).values({ siteId: site!.id, userId: user.id });
      return { id: site!.id, duplicateOf: null };
    }),

  /** Map pins. */
  inBounds: publicProcedure.input(bounds).query(async ({ ctx, input }) => {
    return ctx.db
      .select(listColumns)
      .from(sites)
      .where(
        and(
          ne(sites.stage, "removed"),
          gte(sites.lat, input.minLat),
          lte(sites.lat, input.maxLat),
          gte(sites.lng, input.minLng),
          lte(sites.lng, input.maxLng),
        ),
      )
      .limit(300);
  }),

  /** Closest sites first: the list screen, and "where do the bags go?" after a cleanup. */
  nearby: publicProcedure
    .input(
      z.object({
        ...latLng,
        radiusM: z.number().min(100).max(30_000).default(LIMITS.disposalSearchRadiusM),
        stage: z.enum(SITE_STAGES).exclude(["removed"]).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const box = boundingBox(input, input.radiusM);
      const rows = await ctx.db
        .select(listColumns)
        .from(sites)
        .where(
          and(
            input.stage ? eq(sites.stage, input.stage) : ne(sites.stage, "removed"),
            gte(sites.lat, box.minLat),
            lte(sites.lat, box.maxLat),
            gte(sites.lng, box.minLng),
            lte(sites.lng, box.maxLng),
          ),
        )
        .limit(500);
      const near = rows
        .map((r) => ({ ...r, distanceM: Math.round(distanceM(input, r)) }))
        .filter((r) => r.distanceM <= input.radiusM)
        .sort((a, b) => a.distanceM - b.distanceM)
        .slice(0, 40);
      const counts = await caretakerCounts(ctx.db, near.map((r) => r.id));
      return near.map((r) => ({ ...r, caretakers: counts.get(r.id) ?? 0 }));
    }),

  /** Sites the viewer looks after. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select(listColumns)
      .from(siteCaretakers)
      .innerJoin(sites, eq(sites.id, siteCaretakers.siteId))
      .where(and(eq(siteCaretakers.userId, ctx.user.id), ne(sites.stage, "removed")))
      .orderBy(desc(siteCaretakers.joinedAt));
    const counts = await caretakerCounts(ctx.db, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, caretakers: counts.get(r.id) ?? 0 }));
  }),

  get: publicProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const { db } = ctx;
    const [row] = await db
      .select({ site: sites, photoKey: photos.key, creatorName: users.name })
      .from(sites)
      .innerJoin(photos, eq(photos.id, sites.photoId))
      .innerJoin(users, eq(users.id, sites.createdBy))
      .where(eq(sites.id, input.id));
    if (!row || row.site.stage === "removed") fail("NOT_FOUND", "not_found");

    const caretakers = await db
      .select({ userId: siteCaretakers.userId, name: users.name })
      .from(siteCaretakers)
      .innerJoin(users, eq(users.id, siteCaretakers.userId))
      .where(eq(siteCaretakers.siteId, input.id))
      .orderBy(siteCaretakers.joinedAt);

    const checks = await db
      .select({
        id: siteChecks.id,
        result: siteChecks.result,
        createdAt: siteChecks.createdAt,
        userId: siteChecks.userId,
        userName: users.name,
        photoKey: photos.key,
      })
      .from(siteChecks)
      .innerJoin(users, eq(users.id, siteChecks.userId))
      .leftJoin(photos, eq(photos.id, siteChecks.photoId))
      .where(eq(siteChecks.siteId, input.id))
      .orderBy(desc(siteChecks.createdAt))
      .limit(20);

    // Cleanups whose bags came here: the site's impact.
    const [served] = await db
      .select({ n: count() })
      .from(cleanups)
      .where(and(eq(cleanups.disposalSiteId, input.id), eq(cleanups.status, "verified")));

    const viewer = await ctx.getUser();
    let checkedToday = false;
    if (viewer) {
      const [mine] = await db
        .select({ n: count() })
        .from(siteChecks)
        .where(
          and(
            eq(siteChecks.siteId, input.id),
            eq(siteChecks.userId, viewer.id),
            gte(siteChecks.createdAt, new Date(haitiDayStart())),
          ),
        );
      checkedToday = (mine?.n ?? 0) > 0;
    }

    return {
      ...withPhoto(ctx, { ...row.site, photoKey: row.photoKey }),
      creatorName: row.creatorName,
      caretakers,
      checks: checks.map((c) => withPhoto(ctx, c)),
      cleanupsServed: served?.n ?? 0,
      viewer: {
        signedIn: Boolean(viewer),
        isCaretaker: viewer ? caretakers.some((c) => c.userId === viewer.id) : false,
        isCreator: viewer?.id === row.site.createdBy,
        isAdmin: viewer?.role === "admin",
        checkedToday,
      },
    };
  }),

  /** Become a caretaker ("gadyen"). Anyone can help, from anywhere. */
  join: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await loadSite(ctx.db, input.id);
    await ctx.db.insert(siteCaretakers).values({ siteId: input.id, userId: ctx.user.id }).onConflictDoNothing();
    return { ok: true };
  }),

  leave: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .delete(siteCaretakers)
      .where(and(eq(siteCaretakers.siteId, input.id), eq(siteCaretakers.userId, ctx.user.id)));
    return { ok: true };
  }),

  /**
   * A visit, from the site itself. "setup" (with a photo) makes a proposed site real;
   * "ok" / "full" / "closed" keep an active site's condition current. Paid once per site
   * per day, up to a daily cap; every check counts toward verifying the site.
   */
  check: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        result: z.enum(SITE_CHECK_RESULTS),
        photoId: z.string().optional(),
        ...latLng,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, user } = ctx;
      const site = await loadSite(db, input.id);
      if (distanceM(site, input) > LIMITS.siteCheckRadiusM) fail("FORBIDDEN", "too_far");

      if (input.result === "setup") {
        if (site.stage !== "proposed") fail("BAD_REQUEST", "wrong_status");
        if (!input.photoId) fail("BAD_REQUEST", "photo_invalid");
      } else if (site.stage !== "active") {
        fail("BAD_REQUEST", "wrong_status");
      }
      if (input.photoId) await assertPhotoUsable(db, user.id, input.photoId);

      const now = new Date();
      await db.insert(siteChecks).values({
        siteId: site.id,
        userId: user.id,
        result: input.result,
        photoId: input.photoId ?? null,
        lat: input.lat,
        lng: input.lng,
      });

      if (input.result === "setup") {
        const activated = await db
          .update(sites)
          .set({ stage: "active", condition: "ok", activatedBy: user.id, activatedAt: now, lastCheckedAt: now })
          .where(and(eq(sites.id, site.id), eq(sites.stage, "proposed")))
          .returning({ id: sites.id });
        if (activated.length === 0) fail("CONFLICT", "wrong_status");
        // Setting it up makes you one of its caretakers.
        await db.insert(siteCaretakers).values({ siteId: site.id, userId: user.id }).onConflictDoNothing();
      } else {
        await db.update(sites).set({ condition: input.result, lastCheckedAt: now }).where(eq(sites.id, site.id));
      }

      let paid = false;
      if ((await countToday(db, user.id, "siteChecked", now)) < LIMITS.paidSiteChecksPerDay) {
        const [home] = await db.select({ communityId: users.communityId }).from(users).where(eq(users.id, user.id));
        paid = await award(db, {
          userId: user.id,
          communityId: home?.communityId ?? null,
          reason: "siteChecked",
          sourceId: `${site.id}:${haitiDayStart(now)}`,
        });
      }

      const verified = await tryVerifySite(db, site.id, now);
      return { paid, verified };
    }),

  /** Caretakers keep the details right: name, kind, hours, notes. */
  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        kind: z.enum(SITE_KINDS).optional(),
        name: name.optional(),
        schedule: schedule.optional(),
        note: note.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const site = await loadSite(ctx.db, input.id);
      if (ctx.user.role !== "admin" && !(await isCaretaker(ctx.db, site.id, ctx.user.id))) {
        fail("FORBIDDEN", "caretaker_only");
      }
      const { id, ...changes } = input;
      await ctx.db
        .update(sites)
        .set({
          ...(changes.kind ? { kind: changes.kind } : {}),
          ...(changes.name ? { name: changes.name } : {}),
          ...(changes.schedule !== undefined ? { schedule: changes.schedule || null } : {}),
          ...(changes.note !== undefined ? { note: changes.note || null } : {}),
        })
        .where(eq(sites.id, id));
      return { ok: true };
    }),

  /**
   * Take a site down. Its creator can while it's unverified (a mistake); after that only
   * an admin can, so a verified place can't vanish on one person's say-so.
   */
  remove: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const site = await loadSite(ctx.db, input.id);
    const mayRemove = ctx.user.role === "admin" || (site.createdBy === ctx.user.id && !site.verifiedAt);
    if (!mayRemove) fail("FORBIDDEN", "forbidden");
    await ctx.db.update(sites).set({ stage: "removed" }).where(eq(sites.id, site.id));
    return { ok: true };
  }),

  /** Admin: mark a site verified without waiting for check-ins (e.g. an official dump). */
  adminVerify: adminProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const site = await loadSite(ctx.db, input.id);
    if (!(await verifySite(ctx.db, site.id))) fail("BAD_REQUEST", "wrong_status");
    return { ok: true };
  }),
});
