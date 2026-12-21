import { initTRPC, TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { notifyPlaceFollowers } from "../services/notices";
import type { Context } from "./context";

export const t = initTRPC.context<Context>().create({
  errorFormatter({ shape, error }) {
    // Send the first validation message, not the raw zod issue list.
    if (error.code === "BAD_REQUEST" && error.cause instanceof ZodError) {
      return {
        ...shape,
        message: error.cause.issues[0]?.message ?? shape.message,
      };
    }
    return shape;
  },
});

export const router = t.router;

/**
 * After every successful mutation, tell followers about any new place updates (the SQL
 * triggers wrote them with the state change). In the background: costs the response nothing.
 */
const placeFollowerNotices = t.middleware(async ({ ctx, type, next }) => {
  const result = await next();
  if (type === "mutation" && result.ok && ctx.notifier) {
    const user = await ctx.getUser().catch(() => null);
    notifyPlaceFollowers(ctx, user?.id ?? null);
  }
  return result;
});

export const publicProcedure = t.procedure.use(placeFollowerNotices);

export const protectedProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const user = await ctx.getUser();
  if (!user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in required" });
  }
  if (user.banned) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Account suspended" });
  }
  return next({ ctx: { ...ctx, user } });
});

export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
  }
  return next({ ctx });
});

export function fail(
  code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "TOO_MANY_REQUESTS",
  message: string,
): never {
  throw new TRPCError({ code, message });
}
