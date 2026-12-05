import {
  photos,
  REPORT_CATEGORIES,
  reports,
  SEVERITIES,
  users,
  type Report,
} from "@lakay/db";
import { boundingBox, distanceM, haitiDayStart, LIMITS } from "@lakay/db/rules";
import { and, count, desc, eq, gte, inArray, lte, notExists, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { communeAt } from "@lakay/db/places";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import { bounds, inHaiti, latLng } from "../lib/geo";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { latestPlaceReport, resolvePlace } from "../services/places";
import { assertPhotoUsable } from "../services/photos";

const CLEANED_VISIBLE_MS = 30 * 24 * 60 * 60 * 1000;

export const reportsRouter = router({
  /**
   * File a hotspot. Built for the offline queue: `clientId` makes a retried submission
   * return the original report instead of creating a second one.
   */
  create: protectedProcedure
    .input(
      z.object({
        clientId: z.string().min(8).max(64),
        photoId: z.string(),
        previousReportId: z.string().min(1).max(64).optional(),
        ...latLng,
        category: z.enum(REPORT_CATEGORIES),
        severity: z.enum(SEVERITIES),
        note: z.string().trim().max(280).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, user } = ctx;

      const [existing] = await db
        .select({ id: reports.id })
        .from(reports)
        .where(and(eq(reports.userId, user.id), eq(reports.clientId, input.clientId)));
      if (existing) return { id: existing.id, duplicateOf: null };

      if (!inHaiti(input.lat, input.lng)) fail("BAD_REQUEST", "outside_haiti");
      let previous: Report | null = null;
      let anchor: Report | null = null;
      if (input.previousReportId) {
        const resolved = await resolvePlace(db, input.previousReportId);
        anchor = (await resolvePlace(db, resolved.placeId)).report;
        if (distanceM(anchor, input) > LIMITS.returnReportRadiusM) fail("FORBIDDEN", "return_too_far");
        const latest = await latestPlaceReport(db, resolved.placeId);
        if (latest.status === "open" || latest.status === "planned") return { id: null, duplicateOf: latest.id };
        if (latest.id !== input.previousReportId) fail("CONFLICT", "return_changed");
        if (latest.status !== "cleaned") fail("BAD_REQUEST", "return_not_cleaned");
        previous = latest;
      } else {
        // A normal report at a cleaned spot also continues that place's history.
        const box = boundingBox(input, LIMITS.duplicateReportRadiusM);
        const nearby = await db.select().from(reports).where(and(
          inArray(reports.status, ["open", "planned", "cleaned"]),
          gte(reports.lat, box.minLat), lte(reports.lat, box.maxLat),
          gte(reports.lng, box.minLng), lte(reports.lng, box.maxLng),
        ));
        const close = nearby.filter((r) => distanceM(r, input) <= LIMITS.duplicateReportRadiusM)
          .sort((a, b) => distanceM(a, input) - distanceM(b, input));
        const active = close.find((r) => r.status !== "cleaned");
        if (active) return { id: null, duplicateOf: active.id };
        if (close[0]) {
          const placeId = close[0].placeId ?? close[0].id;
          const latest = await latestPlaceReport(db, placeId);
          if (latest.status === "open" || latest.status === "planned") return { id: null, duplicateOf: latest.id };
          if (latest.status === "cleaned") {
            previous = latest;
            anchor = (await resolvePlace(db, placeId)).report;
          }
        }
      }

      const [today] = await db.select({ n: count() }).from(reports)
        .where(and(eq(reports.userId, user.id), gte(reports.createdAt, new Date(haitiDayStart()))));
      if ((today?.n ?? 0) >= LIMITS.reportsPerDay) fail("TOO_MANY_REQUESTS", "report_limit");
      const photo = await assertPhotoUsable(db, user.id, input.photoId);
      if (previous && anchor) {
        if (photo.lat === null || photo.lng === null || distanceM(anchor, { lat: photo.lat, lng: photo.lng }) > LIMITS.returnReportRadiusM) {
          fail("BAD_REQUEST", "return_photo_location");
        }
        if (Date.now() - photo.createdAt.getTime() > 86_400_000) fail("BAD_REQUEST", "return_photo_old");
      }
      const location = anchor ?? input;
      const [report] = await db.insert(reports).values({
        userId: user.id, communityId: communeAt(location).slug, photoId: input.photoId,
        lat: location.lat, lng: location.lng, category: input.category, severity: input.severity,
        note: input.note || null, clientId: input.clientId,
        placeId: anchor?.id ?? null, previousReportId: previous?.id ?? null, createdAt: new Date(),
      }).onConflictDoNothing().returning({ id: reports.id });
      if (report) return { id: report.id, duplicateOf: null };
      // Two queued retries or return reports can race; each prior occurrence has one successor.
      const [retry] = await db.select({ id: reports.id }).from(reports)
        .where(and(eq(reports.userId, user.id), eq(reports.clientId, input.clientId)));
      if (retry) return { id: retry.id, duplicateOf: null };
      if (previous) {
        const [winner] = await db.select({ id: reports.id }).from(reports).where(eq(reports.previousReportId, previous.id));
        if (winner) return { id: null, duplicateOf: winner.id };
      }
      fail("CONFLICT", "report_taken");
    }),

  /** Map pins: open and planned hotspots, plus ones cleaned in the last 30 days. */
  inBounds: publicProcedure.input(bounds).query(async ({ ctx, input }) => {
    const successor = alias(reports, "successor");
    const rows = await ctx.db
      .select({
        id: reports.id,
        lat: reports.lat,
        lng: reports.lng,
        category: reports.category,
        severity: reports.severity,
        status: reports.status,
        createdAt: reports.createdAt,
        photoKey: photos.key,
      })
      .from(reports)
      .innerJoin(photos, eq(photos.id, reports.photoId))
      .where(
        and(
          notExists(ctx.db.select({ id: successor.id }).from(successor).where(eq(successor.previousReportId, reports.id))),
          gte(reports.lat, input.minLat),
          lte(reports.lat, input.maxLat),
          gte(reports.lng, input.minLng),
          lte(reports.lng, input.maxLng),
          or(
            inArray(reports.status, ["open", "planned"]),
            and(
              eq(reports.status, "cleaned"),
              gte(reports.createdAt, new Date(Date.now() - CLEANED_VISIBLE_MS)),
            ),
          ),
        ),
      )
      .orderBy(desc(reports.createdAt))
      .limit(300);
    return rows.map(({ photoKey, ...r }) => ({ ...r, photoUrl: mediaUrl(ctx.config, photoKey) }));
  }),

  get: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select({
          report: reports,
          photoKey: photos.key,
          reporterName: users.name,
        })
        .from(reports)
        .innerJoin(photos, eq(photos.id, reports.photoId))
        .innerJoin(users, eq(users.id, reports.userId))
        .where(eq(reports.id, input.id));
      if (!row) fail("NOT_FOUND", "not_found");
      const { clientId: _clientId, ...report } = row.report;
      return {
        ...report,
        photoUrl: mediaUrl(ctx.config, row.photoKey),
        reporterName: row.reporterName,
      };
    }),
});
