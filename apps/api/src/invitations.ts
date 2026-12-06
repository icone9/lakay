import { cleanups, communities, teams } from "@lakay/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { html } from "hono/html";
import type { Services } from "./lib/context";
import { cleanupCalendar } from "./lib/invitation";

/** Public, shareable previews: no account or installed app required to read an invitation. */
export function invitationRoutes(getServices: () => Services) {
  const app = new Hono();
  app.get("/team/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[\w-]{1,64}$/.test(id)) return c.notFound();
    const { db, config } = getServices();
    const [team] = await db.select({ name: teams.name, description: teams.description, community: communities.name })
      .from(teams).innerJoin(communities, eq(communities.id, teams.communityId)).where(eq(teams.id, id));
    if (!team) return c.notFound();
    c.header("Cache-Control", "no-store");
    const web = config.WEB_APP_URL ? `${config.WEB_APP_URL.replace(/\/$/, "")}/teams/${encodeURIComponent(id)}` : null;
    return c.html(html`<!doctype html><html lang="ht"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${team.name} · Lakay</title><meta property="og:title" content="${team.name}"><meta name="description" content="Antre nan ekip katye a pou nou òganize netwayaj ansanm.">
      <style>body{margin:0;background:#f7f6f0;color:#121412;font:17px/1.6 system-ui}main{max-width:560px;margin:auto;padding:36px 24px}h1{font-size:42px;line-height:1.1;overflow-wrap:anywhere}p{white-space:pre-wrap}a{display:block;background:#121412;color:white;padding:16px;border-radius:32px;text-align:center;margin:16px 0;text-decoration:none}small{color:#555d55}</style>
      </head><body><main><header>Lakay 🇭🇹 · Ekip katye</header><h1>${team.name}</h1><strong>${team.community}</strong><p>${team.description}</p>
      <a href="${`lakay://teams/${encodeURIComponent(id)}`}">Louvri nan Lakay</a>${web ? html`<a href="${web}">Kontinye sou entènèt</a>` : ""}
      <small>Louvri Lakay pou antre nan ekip la. Ou toujou bezwen enskri apa nan chak netwayaj ou vle patisipe.</small></main></body></html>`);
  });
  app.get("/:id", async (c) => {
    const rawId = c.req.param("id");
    const calendar = rawId.endsWith(".ics");
    const id = calendar ? rawId.slice(0, -4) : rawId;
    if (!/^[\w-]{1,64}$/.test(id)) return c.notFound();
    const { db, config } = getServices();
    const [cleanup] = await db.select().from(cleanups).where(eq(cleanups.id, id));
    if (!cleanup) return c.notFound();
    c.header("Cache-Control", "no-store");
    const invitationUrl = new URL(`/invite/${encodeURIComponent(id)}`, c.req.url).href;
    const open = cleanup.status === "planned" || cleanup.status === "active";
    if (calendar) {
      if (!open) return c.text("Netwayaj sa a pa louvri ankò.", 409);
      c.header("Content-Disposition", `attachment; filename="lakay-${id}.ics"`);
      return c.body(cleanupCalendar(cleanup, invitationUrl), 200, { "Content-Type": "text/calendar; charset=utf-8" });
    }
    const [community] = cleanup.communityId ? await db.select({ name: communities.name })
      .from(communities).where(eq(communities.id, cleanup.communityId)) : [];
    const when = new Intl.DateTimeFormat("fr-HT", {
      dateStyle: "full", timeStyle: "short", timeZone: "America/Port-au-Prince",
    }).format(cleanup.startsAt);
    const appUrl = `lakay://cleanup/${encodeURIComponent(id)}`;
    const webUrl = config.WEB_APP_URL ? `${config.WEB_APP_URL.replace(/\/$/, "")}/cleanup/${encodeURIComponent(id)}` : null;
    const mapUrl = `https://www.openstreetmap.org/?mlat=${cleanup.lat}&mlon=${cleanup.lng}#map=17/${cleanup.lat}/${cleanup.lng}`;
    return c.html(html`<!doctype html><html lang="ht"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${cleanup.title} · Lakay</title><meta name="description" content="Ann netwaye katye nou ansanm. Gade lè a ak kote pou nou rankontre.">
      <meta property="og:title" content="${cleanup.title}"><meta property="og:description" content="${when} · ${community?.name ?? "Ayiti"}">
      <style>body{margin:0;background:#F7F6F0;color:#121412;font:17px/1.6 system-ui,sans-serif}main{max-width:560px;margin:auto;padding:36px 24px}header{font-size:25px;font-weight:900;margin-bottom:48px}h1{font-size:clamp(32px,7vw,48px);line-height:1.1;letter-spacing:-1.5px}small{font-size:14px;color:#555d55}.label{display:inline-block;background:#D9F563;padding:4px 12px;border-radius:30px;font-weight:700}dl{margin:28px 0}dt{font-size:13px;font-weight:800;text-transform:uppercase;margin-top:20px}dd{margin:0}a{color:inherit}nav{display:grid;gap:12px;margin:32px 0}.button{padding:14px 20px;border-radius:30px;text-decoration:none;text-align:center;font-weight:800;border:1px solid #c8cdc3}.primary{background:#121412;color:#f7f6f0;border-color:#121412}p{white-space:pre-wrap}.closed{background:#fff0d5;padding:16px;border-radius:18px}</style>
      </head><body><main><header>Lakay 🇭🇹</header><span class="label">Ann fè sa ansanm</span><h1>${cleanup.title}</h1>
      <dl><dt>Ki lè?</dt><dd>${when} <small>· Lè Ayiti</small></dd><dt>Ki kote?</dt><dd>${community?.name ?? "Ayiti"} · <a href="${mapUrl}">Gade pwen rankont la</a></dd></dl>
      ${cleanup.description ? html`<p>${cleanup.description}</p>` : ""}
      ${!open ? html`<p class="closed">${cleanup.status === "cancelled" ? "Netwayaj sa a anile." : "Netwayaj sa a pa louvri ankò."}</p>` : ""}
      <nav><a class="button primary" href="${appUrl}">Louvri nan Lakay</a>
      ${webUrl ? html`<a class="button" href="${webUrl}">Kontinye sou entènèt</a>` : ""}
      ${open ? html`<a class="button" href="${invitationUrl}.ics">Ajoute nan kalandriye mwen</a>` : ""}</nav>
      <small>${open ? "Louvri Lakay pou w enskri. Ajoute dat la nan kalandriye ou pou w sonje; sa pa enskri w nan netwayaj la." : "Ou ka toujou louvri Lakay pou wè detay yo."}</small>
      </main></body></html>`);
  });
  return app;
}
