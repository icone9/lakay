import { cleanupHelpOffers, cleanupPickups, cleanups, HELP_KINDS, users, type Cleanup, type HelpKind } from "@lakay/db";
import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Context } from "../lib/context";
import { fail, protectedProcedure, publicProcedure, router } from "../lib/trpc";
import { notifyOfferReviewed, notifyOfferSaved } from "../services/notices";

const cleanupInput = { cleanupId: z.string().min(1) };
const version = z.number().int().min(0);
const offerInput = z.object({ offerId: z.string().min(1), version });

async function load(ctx: Context, cleanupId: string) {
  const [cleanup] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, cleanupId));
  if (!cleanup) fail("NOT_FOUND", "not_found");
  const [pickup] = await ctx.db.select().from(cleanupPickups).where(eq(cleanupPickups.cleanupId, cleanupId));
  return { cleanup, pickup };
}

function helpKinds(cleanup: Cleanup, pickupStatus?: string): readonly HelpKind[] {
  if (cleanup.status === "planned" || cleanup.status === "active") {
    return HELP_KINDS.filter((kind) => kind !== "transport" || pickupStatus !== "collected");
  }
  if ((cleanup.status === "submitted" || cleanup.status === "verified") && cleanup.disposal === "waiting" && pickupStatus !== "collected") {
    return ["transport"];
  }
  return [];
}

function pickupRelevant(cleanup: Cleanup, hasPlan: boolean) {
  return hasPlan || cleanup.status === "planned" || cleanup.status === "active" ||
    ((cleanup.status === "submitted" || cleanup.status === "verified") && cleanup.disposal === "waiting");
}

function assertPickupEditable(cleanup: Cleanup, userId: string, hasPlan: boolean) {
  if (cleanup.organizerId !== userId) fail("FORBIDDEN", "organizer_only");
  if (cleanup.status === "cancelled" || cleanup.status === "rejected" || !pickupRelevant(cleanup, hasPlan)) {
    fail("BAD_REQUEST", "cleanup_closed");
  }
}

export const coordinationRouter = router({
  /** Account-scoped keys keep private offer notes out of another account's query cache. */
  get: publicProcedure.input(z.object({ ...cleanupInput, accountId: z.string().nullable() }))
    .query(async ({ ctx, input }) => {
      const viewer = await ctx.getUser();
      if ((viewer?.id ?? null) !== input.accountId) fail("FORBIDDEN", "forbidden");
      const { cleanup, pickup } = await load(ctx, input.cleanupId);
      const organizer = viewer?.id === cleanup.organizerId;
      const offers = await ctx.db.select({
        id: cleanupHelpOffers.id,
        userId: cleanupHelpOffers.userId,
        name: users.name,
        kind: cleanupHelpOffers.kind,
        note: cleanupHelpOffers.note,
        status: cleanupHelpOffers.status,
        version: cleanupHelpOffers.version,
      }).from(cleanupHelpOffers)
        .innerJoin(users, eq(users.id, cleanupHelpOffers.userId))
        .where(and(eq(cleanupHelpOffers.cleanupId, cleanup.id), organizer ? undefined : or(
          eq(cleanupHelpOffers.status, "accepted"),
          viewer ? eq(cleanupHelpOffers.userId, viewer.id) : undefined,
        )))
        .orderBy(asc(cleanupHelpOffers.createdAt), asc(cleanupHelpOffers.id));
      const canManagePickup = organizer && !["cancelled", "rejected"].includes(cleanup.status) && pickupRelevant(cleanup, Boolean(pickup));
      return {
        pickup: pickup ?? null,
        pickupRelevant: pickupRelevant(cleanup, Boolean(pickup)),
        canManagePickup: canManagePickup && pickup?.status !== "collected",
        canCollect: canManagePickup && pickup?.status === "scheduled" && cleanup.status !== "planned",
        helpKinds: helpKinds(cleanup, pickup?.status),
        offers: offers.map((offer) => ({
          ...offer,
          mine: offer.userId === viewer?.id,
          // Only the author and organizer see the free-text details.
          note: organizer || offer.userId === viewer?.id ? offer.note : null,
        })),
      };
    }),

  saveOffer: protectedProcedure.input(z.object({
    ...cleanupInput,
    kind: z.enum(HELP_KINDS),
    note: z.string().trim().min(3).max(280),
    version,
  })).mutation(async ({ ctx, input }) => {
    const { cleanup, pickup } = await load(ctx, input.cleanupId);
    if (!helpKinds(cleanup, pickup?.status).includes(input.kind)) fail("BAD_REQUEST", "cleanup_closed");
    const [existing] = await ctx.db.select({ id: cleanupHelpOffers.id }).from(cleanupHelpOffers)
      .where(and(eq(cleanupHelpOffers.cleanupId, cleanup.id), eq(cleanupHelpOffers.userId, ctx.user.id), eq(cleanupHelpOffers.kind, input.kind)));
    if (!existing && input.version !== 0) fail("CONFLICT", "coordination_changed");
    const status = cleanup.organizerId === ctx.user.id ? "accepted" : "offered";
    const [offer] = await ctx.db.insert(cleanupHelpOffers).values({
      cleanupId: cleanup.id, userId: ctx.user.id, kind: input.kind, note: input.note, status,
    }).onConflictDoUpdate({
      target: [cleanupHelpOffers.cleanupId, cleanupHelpOffers.userId, cleanupHelpOffers.kind],
      set: { note: input.note, status, version: sql`${cleanupHelpOffers.version} + 1`, updatedAt: new Date() },
      where: eq(cleanupHelpOffers.version, input.version),
    }).returning({ id: cleanupHelpOffers.id });
    if (!offer) fail("CONFLICT", "coordination_changed");
    notifyOfferSaved(ctx, offer.id, ctx.user.id);
    return offer;
  }),

  withdrawOffer: protectedProcedure.input(offerInput).mutation(async ({ ctx, input }) => {
    const [offer] = await ctx.db.select().from(cleanupHelpOffers).where(eq(cleanupHelpOffers.id, input.offerId));
    if (!offer) fail("NOT_FOUND", "not_found");
    if (offer.userId !== ctx.user.id) fail("FORBIDDEN", "forbidden");
    const updated = await ctx.db.update(cleanupHelpOffers)
      .set({ status: "withdrawn", version: sql`${cleanupHelpOffers.version} + 1`, updatedAt: new Date() })
      .where(and(eq(cleanupHelpOffers.id, offer.id), eq(cleanupHelpOffers.version, input.version), inArray(cleanupHelpOffers.status, ["offered", "accepted"])))
      .returning({ id: cleanupHelpOffers.id });
    if (!updated.length) fail("CONFLICT", "coordination_changed");
    return { ok: true };
  }),

  reviewOffer: protectedProcedure.input(offerInput.extend({ decision: z.enum(["accepted", "declined"]) }))
    .mutation(async ({ ctx, input }) => {
      const [offer] = await ctx.db.select().from(cleanupHelpOffers).where(eq(cleanupHelpOffers.id, input.offerId));
      if (!offer) fail("NOT_FOUND", "not_found");
      const { cleanup, pickup } = await load(ctx, offer.cleanupId);
      if (cleanup.organizerId !== ctx.user.id) fail("FORBIDDEN", "organizer_only");
      if (!helpKinds(cleanup, pickup?.status).includes(offer.kind)) fail("BAD_REQUEST", "cleanup_closed");
      const updated = await ctx.db.update(cleanupHelpOffers)
        .set({ status: input.decision, version: sql`${cleanupHelpOffers.version} + 1`, updatedAt: new Date() })
        .where(and(eq(cleanupHelpOffers.id, offer.id), eq(cleanupHelpOffers.version, input.version),
          input.decision === "accepted" ? eq(cleanupHelpOffers.status, "offered") : inArray(cleanupHelpOffers.status, ["offered", "accepted"])))
        .returning({ id: cleanupHelpOffers.id });
      if (!updated.length) fail("CONFLICT", "coordination_changed");
      notifyOfferReviewed(ctx, offer.id, ctx.user.id);
      return { ok: true };
    }),

  savePickup: protectedProcedure.input(z.object({
    ...cleanupInput,
    version,
    status: z.enum(["needed", "scheduled"]),
    collectorName: z.string().trim().max(80).optional(),
    pickupAt: z.number().int().min(0).max(8_640_000_000_000_000).optional(),
    meetingPoint: z.string().trim().max(160).optional(),
    destination: z.string().trim().max(160).optional(),
    note: z.string().trim().max(280).optional(),
  }).superRefine((input, ctx) => {
    if (input.status === "scheduled" && (!input.collectorName || input.pickupAt === undefined || !input.meetingPoint || !input.destination)) {
      ctx.addIssue({ code: "custom", message: "pickup_details_required" });
    }
  })).mutation(async ({ ctx, input }) => {
    const { cleanup, pickup } = await load(ctx, input.cleanupId);
    assertPickupEditable(cleanup, ctx.user.id, Boolean(pickup));
    if (!pickup && input.version !== 0) fail("CONFLICT", "coordination_changed");
    if (pickup?.status === "collected") fail("CONFLICT", "coordination_changed");
    if (input.status === "scheduled" && input.pickupAt! < cleanup.startsAt.getTime()) fail("BAD_REQUEST", "pickup_before_cleanup");
    const scheduled = input.status === "scheduled";
    const fields = {
      status: input.status,
      collectorName: scheduled ? input.collectorName! : null,
      pickupAt: scheduled ? new Date(input.pickupAt!) : null,
      meetingPoint: scheduled ? input.meetingPoint! : null,
      destination: scheduled ? input.destination! : null,
      note: input.note || null,
      collectedAt: null,
      updatedBy: ctx.user.id,
      updatedAt: new Date(),
    };
    const rows = await ctx.db.insert(cleanupPickups).values({ cleanupId: cleanup.id, ...fields })
      .onConflictDoUpdate({ target: cleanupPickups.cleanupId,
        set: { ...fields, version: sql`${cleanupPickups.version} + 1` },
        where: and(eq(cleanupPickups.version, input.version), ne(cleanupPickups.status, "collected")),
      }).returning({ version: cleanupPickups.version });
    if (!rows.length) fail("CONFLICT", "coordination_changed");
    return rows[0]!;
  }),

  collectPickup: protectedProcedure.input(z.object({ ...cleanupInput, version }))
    .mutation(async ({ ctx, input }) => {
      const { cleanup, pickup } = await load(ctx, input.cleanupId);
      assertPickupEditable(cleanup, ctx.user.id, Boolean(pickup));
      if (cleanup.status === "planned") fail("BAD_REQUEST", "pickup_not_started");
      const rows = await ctx.db.update(cleanupPickups)
        .set({ status: "collected", collectedAt: new Date(), updatedBy: ctx.user.id, updatedAt: new Date(), version: sql`${cleanupPickups.version} + 1` })
        .where(and(eq(cleanupPickups.cleanupId, cleanup.id), eq(cleanupPickups.status, "scheduled"), eq(cleanupPickups.version, input.version)))
        .returning({ version: cleanupPickups.version });
      if (!rows.length) fail("CONFLICT", "coordination_changed");
      // A collection declaration never awards points or verifies the cleanup.
      return rows[0]!;
    }),
});
