import {
  photos,
  REPORT_CATEGORIES,
  reports,
  SEVERITIES,
  users,
} from "@lakay/db";
import { boundingBox, distanceM, haitiDayStart, LIMITS } from "@lakay/db/rules";
import { and, count, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { communeAt } from "@lakay/db/places";
import { z } from "zod";
import { mediaUrl } from "../lib/config";
import { bounds, inHaiti, latLng } from "../lib/geo";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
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

      const [today] = await db
        .select({ n: count() })
        .from(reports)
        .where(
          and(
            eq(reports.userId, user.id),
            gte(reports.createdAt, new Date(haitiDayStart())),
          ),
        );
      if ((today?.n ?? 0) >= LIMITS.reportsPerDay) {
        fail("TOO_MANY_REQUESTS", "report_limit");
      }

      // Same spot already flagged and still open: point the user at it instead of
      // stacking a second pin on the map.
      const box = boundingBox(input, LIMITS.duplicateReportRadiusM);
      const nearby = await db
        .select({ id: reports.id, lat: reports.lat, lng: reports.lng })
        .from(reports)
        .where(
          and(
            inArray(reports.status, ["open", "planned"]),
            gte(reports.lat, box.minLat),
            lte(reports.lat, box.maxLat),
            gte(reports.lng, box.minLng),
            lte(reports.lng, box.maxLng),
          ),
        );
      const duplicate = nearby.find(
        (r) => distanceM(r, input) <= LIMITS.duplicateReportRadiusM,
      );
      if (duplicate) return { id: null, duplicateOf: duplicate.id };

      await assertPhotoUsable(db, user.id, input.photoId);

      const [report] = await db
        .insert(reports)
        .values({
          userId: user.id,
          communityId: communeAt(input).slug,
          photoId: input.photoId,
          lat: input.lat,
          lng: input.lng,
          category: input.category,
          severity: input.severity,
          note: input.note || null,
          clientId: input.clientId,
        })
        .returning({ id: reports.id });
      return { id: report!.id, duplicateOf: null };
    }),

  /** Map pins: open and planned hotspots, plus ones cleaned in the last 30 days. */
  inBounds: publicProcedure.input(bounds).query(async ({ ctx, input }) => {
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
