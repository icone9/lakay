import { paymentAttempts } from "@lakay/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createContext, type Services } from "./lib/context";
import { handleWebhook, settleAttempt } from "./services/online-payments";

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Icone Pay's side of a payment (docs/ICONE_PAY_PLAN.md):
 * - `POST /api/webhooks/icone-pay`: signed events; the only way online money is recorded.
 * - `GET /pay/return/:attemptId`: the HTTPS success/cancel URL Icone Pay sends the
 *   customer to; it hands over to the app (`lakay://pay/…`), which closes the browser.
 * - `GET /pay/dev/…`: a fake checkout for local development without Icone Pay keys.
 */
export function paymentRoutes(getServices: () => Services) {
  const app = new Hono();

  app.post("/api/webhooks/icone-pay", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }), async (c) => {
    const services = getServices();
    const raw = await c.req.text();
    const ctx = createContext(services, c.req.raw.headers, (task) => { try { c.executionCtx.waitUntil(task); } catch { /* Node */ } });
    let status: number;
    try { status = await handleWebhook(ctx, raw, c.req.header("X-IconePay-Signature") ?? null); }
    catch { console.error("Icone Pay webhook failed"); status = 500; } // 5xx: Icone Pay retries.
    return c.json({ ok: status === 200 }, status as 200);
  });

  app.get("/pay/return/:attemptId", (c) => {
    const id = c.req.param("attemptId");
    if (!ID.test(id)) return c.notFound();
    const result = c.req.query("result") === "success" ? "success" : "cancel";
    c.header("Cache-Control", "no-store");
    return c.redirect(`lakay://pay/${id}?result=${result}`, 302);
  });

  app.get("/pay/dev/:attemptId", async (c) => {
    const services = getServices();
    if (services.payments?.kind !== "dev") return c.notFound();
    const id = c.req.param("attemptId");
    const [a] = ID.test(id) ? await services.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, id)) : [];
    if (!a) return c.notFound();
    const amount = new Intl.NumberFormat("fr-HT", { style: "currency", currency: "HTG" }).format(a.amountMinor / 100);
    return c.html(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Icone Pay (dev)</title><body style="font-family:system-ui;padding:24px;max-width:420px;margin:auto">
<p style="color:#b45309"><b>Devlopman sèlman.</b> Pa gen lajan ki deplase.</p>
<h1 style="font-size:22px">Peye ${amount}</h1>
<p><a href="/pay/dev/${id}/success" style="display:block;padding:14px;background:#15803d;color:#fff;text-align:center;border-radius:10px;text-decoration:none">Peye</a></p>
<p><a href="/pay/return/${id}?result=cancel" style="display:block;padding:14px;text-align:center">Anile</a></p></body>`);
  });

  app.get("/pay/dev/:attemptId/success", async (c) => {
    const services = getServices();
    if (services.payments?.kind !== "dev") return c.notFound();
    const id = c.req.param("attemptId");
    const [a] = ID.test(id) ? await services.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, id)) : [];
    if (!a) return c.notFound();
    const ctx = createContext(services, c.req.raw.headers, (task) => { try { c.executionCtx.waitUntil(task); } catch { /* Node */ } });
    await settleAttempt(ctx, a.id, `dev_${a.id}`, a.amountMinor, "htg");
    return c.redirect(`/pay/return/${a.id}?result=success`, 302);
  });

  return app;
}
