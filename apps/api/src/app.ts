import { companyDocumentRoutes } from "./company-documents";
import { allowedOrigin } from "./lib/origins";
import { sql } from "drizzle-orm";
import { paymentProofRoutes } from "./payment-proofs";
import { paymentRoutes } from "./payment-routes";
import { receiptRoutes } from "./receipts";
import { trpcServer } from "@hono/trpc-server";
import { photos } from "@lakay/db";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { nanoid } from "nanoid";
import { mediaUrl } from "./lib/config";
import { createContext, type Services } from "./lib/context";
import { appRouter } from "./routers";

import { invitationRoutes } from "./invitations";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The whole API, independent of host. `node.ts` and `worker.ts` build `Services`
 * for their platform and hand them in.
 */
export function createApp(getServices: () => Services) {
  const app = new Hono();

  app.route("/invite", invitationRoutes(getServices));

  app.use("*", async (c, next) => {
    const origin = c.req.header("Origin");
    if (origin && (c.req.path.startsWith("/api/") || c.req.path.startsWith("/trpc/")) && !allowedOrigin(getServices().config, origin)) {
      return c.json({ error: "forbidden" }, 403);
    }
    await next();
  });
  app.use("*", cors({ origin: (origin) => allowedOrigin(getServices().config, origin) ? origin : undefined, credentials: true }));

  app.route("/api/company-documents", companyDocumentRoutes(getServices));
  app.route("/api/payment-proofs", paymentProofRoutes(getServices));
  app.route("/api/receipts", receiptRoutes(getServices));
  app.route("/", paymentRoutes(getServices));

  app.get("/health", async (c) => {
    c.header("Cache-Control", "no-store");
    try {
      const services = getServices();
      const ready = await services.db.get<{ tables: number; communities: number }>(sql`SELECT
        (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('users','communities','cleanups','campaign_claims','fund_contributions','manual_payouts','payment_proofs','collection_providers','collection_plans','household_addresses','collection_requests','company_invoices','company_payments','company_pickups','company_payouts','company_documents')) AS tables,
        (SELECT COUNT(*) FROM communities) AS communities`);
      if (ready?.tables !== 16 || ready.communities === 0 || (services.config.NODE_ENV === "production" && !services.receiptStorage)) return c.json({ ok: false }, 503);
      return c.json({ ok: true });
    } catch { return c.json({ ok: false }, 503); }
  });

  app.get("/", (c) => c.json({ name: "lakay-api", ok: true }));

  app.on(["GET", "POST"], "/api/auth/*", (c) =>
    getServices().auth.handler(c.req.raw),
  );

  /**
   * Photo upload, separate from tRPC because it's multipart. The app compresses
   * before sending (~200–400 KB). Returns a photo id that reports/cleanups reference.
   */
  app.post("/api/photos", async (c) => {
    const services = getServices();
    const session = await services.auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "unauthorized" }, 401);
    if ((session.user as { banned?: boolean }).banned) {
      return c.json({ error: "suspended" }, 403);
    }

    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return c.json({ error: "file_missing" }, 400);
    if (!PHOTO_TYPES.has(file.type)) return c.json({ error: "file_type" }, 400);
    if (file.size > MAX_PHOTO_BYTES) return c.json({ error: "file_too_large" }, 413);

    const num = (key: string) => {
      const value = Number(form?.get(key));
      return Number.isFinite(value) && form?.get(key) !== null ? value : null;
    };

    const bytes = await file.arrayBuffer();
    const hash = await sha256Hex(bytes);

    const [existing] = await services.db
      .select()
      .from(photos)
      .where(eq(photos.sha256, hash));
    if (existing) {
      // A retried upload from the offline queue: hand back the same photo.
      if (existing.userId === session.user.id) {
        return c.json({ id: existing.id, url: mediaUrl(services.config, existing.key) });
      }
      return c.json({ error: "photo_reused" }, 409);
    }

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const key = `photos/${new Date().toISOString().slice(0, 7)}/${nanoid()}.${ext}`;
    await services.storage.put(key, bytes, file.type);

    const [photo] = await services.db
      .insert(photos)
      .values({
        userId: session.user.id,
        key,
        sha256: hash,
        lat: num("lat"),
        lng: num("lng"),
      })
      .onConflictDoNothing()
      .returning();
    if (!photo) {
      // Lost a race with an identical concurrent upload.
      const [winner] = await services.db
        .select()
        .from(photos)
        .where(and(eq(photos.sha256, hash), eq(photos.userId, session.user.id)));
      if (!winner) return c.json({ error: "photo_reused" }, 409);
      return c.json({ id: winner.id, url: mediaUrl(services.config, winner.key) });
    }
    return c.json({ id: photo.id, url: mediaUrl(services.config, key) });
  });

  /** Serves photos. In production put R2's public domain in MEDIA_URL instead. */
  app.get("/media/*", async (c) => {
    const key = c.req.path.slice("/media/".length);
    if (!key.startsWith("photos/")) return c.notFound();
    const object = await getServices().storage.get(key);
    if (!object) return c.notFound();
    return new Response(object.body, {
      headers: {
        "Content-Type": object.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  app.use(
    "/trpc/*",
    trpcServer({
      router: appRouter,
      createContext: (_opts, c) =>
        createContext(getServices(), c.req.raw.headers, (task) => {
          // Workers stop a request's work at the response unless told to wait.
          // Node has no execution context and simply keeps running the promise.
          try { c.executionCtx.waitUntil(task); } catch { /* Node */ }
        }),
    }),
  );

  return app;
}
