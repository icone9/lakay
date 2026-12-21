import { pushDevices } from "@lakay/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../lib/trpc";

const token = z.string().min(10).max(4096);

/**
 * Push devices and the in-app inbox. Beeper's device registry is what push goes to;
 * `push_devices` is our record of which account holds which device.
 */
export const notificationsRouter = router({
  /**
   * A short-lived token for the inbox on the phone. The subscriber is always the
   * session's user: the server key mints a session for any id it is given, so taking
   * one from input would let anyone read anyone's inbox. `null` when there is no inbox
   * service (development without Beeper).
   */
  widgetSession: protectedProcedure.mutation(async ({ ctx }) => {
    const session = await ctx.notifier?.widgetSession({ userId: ctx.user.id, name: ctx.user.name || undefined });
    return session ? { ...session, subscriberId: ctx.user.id } : null;
  }),

  /**
   * Receive push on this device. Safe on every app start: the same token again only
   * refreshes it, and a token another account held moves to this one. The phone should
   * remember the token only when `confirmed`, and retry otherwise.
   */
  registerDevice: protectedProcedure
    .input(z.object({
      token,
      platform: z.enum(["android", "ios", "web"]),
      deviceName: z.string().trim().max(120).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      await ctx.db.insert(pushDevices)
        .values({ userId: ctx.user.id, token: input.token, platform: input.platform, deviceName: input.deviceName ?? null })
        .onConflictDoUpdate({
          target: pushDevices.token,
          // A phone can change hands: the token now belongs to whoever signed in on it.
          set: { userId: ctx.user.id, platform: input.platform, deviceName: input.deviceName ?? null, confirmedAt: null, updatedAt: now },
        });
      const confirmed = (await ctx.notifier?.registerDevice({ userId: ctx.user.id, ...input })) ?? false;
      if (confirmed) {
        await ctx.db.update(pushDevices).set({ confirmedAt: now })
          .where(and(eq(pushDevices.token, input.token), eq(pushDevices.userId, ctx.user.id)));
      }
      return { confirmed };
    }),

  /**
   * Stop pushing to this device for this user, on sign-out. Only the caller's own row:
   * a stale phone must not detach a device someone else has since signed in on.
   */
  unregisterDevice: protectedProcedure.input(z.object({ token })).mutation(async ({ ctx, input }) => {
    const removed = await ctx.db.delete(pushDevices)
      .where(and(eq(pushDevices.token, input.token), eq(pushDevices.userId, ctx.user.id)))
      .returning({ id: pushDevices.id });
    if (removed.length > 0) await ctx.notifier?.unregisterDevice({ userId: ctx.user.id, token: input.token });
    return { ok: true };
  }),

  /**
   * Stop pushing to a device by its token alone, for a phone that signed out offline or
   * whose session expired. Holding the token is the proof: only that device has it.
   */
  releaseDevice: publicProcedure.input(z.object({ token })).mutation(async ({ ctx, input }) => {
    const [row] = await ctx.db.delete(pushDevices).where(eq(pushDevices.token, input.token))
      .returning({ userId: pushDevices.userId });
    if (row) await ctx.notifier?.unregisterDevice({ userId: row.userId, token: input.token });
    return { released: Boolean(row) };
  }),
});
