# Lakay 🇭🇹

> **Lakay nou. Responsablite nou.** Report trash, organize cleanups, prove them with
> before/after photos, and earn status for your community.

Working name. The MVP covers sign-in by phone, hotspot reports (offline-first), a map,
cleanup events, before/after verification, server-side points and leaderboards.

```
apps/mobile    Expo SDK 57 · Expo Router · NativeWind · tRPC client · Kreyòl/FR/EN
apps/api       Hono · tRPC · better-auth (phone OTP) · runs on Node (dev) or Cloudflare Workers
packages/db    Drizzle schema for Turso/libSQL · migrations · pure game rules (shared)
```

## Run it locally (no accounts needed)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # then set AUTH_SECRET (openssl rand -base64 32)
pnpm db:migrate && pnpm db:seed             # creates apps/api/local.db + 11 communities
pnpm dev:api                                # http://localhost:3101
pnpm dev:mobile                             # scan the QR with Expo Go
```

- Lakay uses its own ports (API **3101**, Metro **8082**) so it runs alongside KMarkets
  (3001 / 8081) without clashing.
- The phone finds the API automatically, using Metro's LAN IP on port 3101. Set
  `EXPO_PUBLIC_API_URL` to override that.
- **The sign-in code is printed in the API terminal**: `📱 SMS to +509…: Lakay: kòd ou se 123456`.
  Nothing is sent by SMS until the Twilio env vars are set.
- Verifying a cleanup for real takes 3 accounts (an organizer and 2 participants) near each
  other. The whole flow is also covered by `apps/api/src/cleanup-flow.test.ts` (`pnpm test`).
- **Demo content:** `pnpm db:seed-demo` fills the local DB with people, hotspots and cleanups
  in every state (sign in as `+509 3700 0001`). It refuses to run against a remote database.
- **Design preview without a phone:** `EXPO_PUBLIC_API_URL=http://localhost:3101 pnpm -F @lakay/mobile web`
  runs the app in a browser, real map included.
- To make yourself an admin (approve/reject cleanups):
  `sqlite3 apps/api/local.db "update users set role='admin' where phone_number='+509…'"`

## Game rules (`packages/db/src/rules.ts`)

**Reward verified action, not reports.** Points are only paid when a cleanup is *verified*:

| Who | When | Points |
|---|---|---|
| Each participant who confirmed "I was there" (GPS within 300 m) | cleanup verified | 50 |
| Organizer (on site for both photos, within 250 m) | cleanup verified | 50 + 100 |
| Person who reported the hotspot | their hotspot gets cleaned | 5 |

A cleanup goes **planned → active** (BEFORE photo) **→ submitted** (AFTER photo + bags)
**→ verified**, once **2 participants other than the organizer** confirm, or an admin
verifies it.

Anti-farming checks:
- Photos come from the camera only, never the gallery.
- A photo hash can never be used twice.
- GPS must be inside Haiti and within distance of the site.
- Paid attendance is capped at 3 cleanups per day.
- Reports are capped at 10 per day.
- Two reports within 30 m are merged.
- The points ledger has a unique (user, reason, source) index, so nothing is ever paid twice.

### Disposal sites ("depo")

A cleaned street only stays clean if the bags have somewhere to go. Neighbors find,
set up and look after the places trash can go: truck collection points, bins, official
dumps, recyclers and compost. Screens are `/sites`, `/sites/new` and `/sites/[id]`;
sites also show on the map under "Depo".

- **Propose** (on site, camera photo + GPS): either a spot that *could* work ("Se yon
  ide", stage `proposed`) or a place already in use ("Li deja la", stage `active`).
- **Caretakers ("gadyen")**: anyone can join a site to help make it happen and keep it working.
- **Set up**: a proposed site becomes `active` when someone posts a "setup" photo from the spot.
- **Check-ins**: from within 150 m, "Li bon" / "Li plen" / "Li fèmen". The latest one sets
  the site's condition. Each check pays 2 points, once per site per day, up to 5 per day.
- **Verified** after 2 people other than the creator check it "ok" (or set it up). The
  proposer and whoever set it up then get 20 points each.
- **Cleanups say where the bags went** with the AFTER photo: a nearby active site, the
  truck, or "not yet" (which points the organizer to proposing a site).
- Caretakers can edit name, hours and notes. The creator can remove an unverified site;
  only an admin can remove a verified one. Limit: 3 new sites per person per day; two
  sites of the same kind within 40 m are merged.

## Go live on Turso + Cloudflare

```bash
turso db create lakay
turso db show lakay --url               # → DATABASE_URL in apps/api/.env
turso db tokens create lakay            # → DATABASE_AUTH_TOKEN
pnpm db:migrate && pnpm db:seed         # now runs against Turso

cd apps/api
wrangler r2 bucket create lakay-photos
wrangler secret put DATABASE_URL        # and DATABASE_AUTH_TOKEN, AUTH_SECRET, TWILIO_*
wrangler deploy
```

Then build the app with `EXPO_PUBLIC_API_URL=https://api.lakay.app`.

The map is MapLibre + OpenStreetMap ([OpenFreeMap](https://openfreemap.org)) in a WebView:
no Google Maps key, no tile key, no usage limits. The style URL lives in
`apps/mobile/components/map/html.ts` if you ever want another provider.

## Design

Flat & bold: warm off-white ground, black pill buttons, lime as Lakay's colour, and solid
orange / purple / cyan / pink tiles. Headlines in Bricolage Grotesque with one word in
colour, body in Plus Jakarta Sans, and a floating dark tab bar whose active tab grows
into a lime pill. Kit in `apps/mobile/components/ui.tsx`, colours in
`apps/mobile/lib/palette.js`. The 3D icons are
[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT licence),
bundled as PNGs in `apps/mobile/assets/emoji/`.

## Not built yet (on purpose)

The roadmap order is rewards marketplace and sponsors, then badges and challenges,
push notifications (e.g. telling caretakers when their site is full), an admin web dashboard.

Before building any of these, run a pilot in one neighborhood and answer:
- Do people come back for a second cleanup?
- Will one business pay $50–100 to sponsor a challenge?
