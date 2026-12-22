# Lakay public website

React Router **8.5.3 Framework Mode**, React 19.3, Vite and Tailwind 4. Kreyòl-first,
server-rendered HTML, locally hosted Bricolage Grotesque and Plus Jakarta Sans fonts.
The shared header, mobile menu, footer, error pages and design tokens form the shell
for the public directories. Routes include `/`, `/download`, `/cleanups`,
`/cleanup/:id`, `/teams`, `/teams/:id`, `/providers`, `/providers/:id`, and `/impact`. Header and footer links reach these public pages. Web account features are
not implemented yet. Existing mobile/API production configuration work is independent.

From the repository root:

```sh
pnpm install
pnpm dev:web
pnpm build:web
pnpm --filter @lakay/web check-types
pnpm --filter @lakay/web test
pnpm --filter @lakay/web start
```

Development listens on `http://127.0.0.1:3005`. The production server starts from
`build/server/index.js` after a build (`PORT` selects its port). A Node 24 LTS host is
suitable for local/release preview. No Cloudflare deployment is created by this work;
a Worker adapter and deployment configuration are a separate release step.

The web app does not need database credentials, auth secrets or any private API.
No user sessions/cookies are forwarded to the API. No analytics or external font
requests are installed. Copy `.env.example` to `.env` for development; provide
server environment variables to the production host:

- `LAKAY_API_URL`: optional API **origin** for the existing public API and its `impact.summary`, `communities.list`,
  `teams.list`, `teams.get`, `providers.list`, `providers.get`, `cleanups.directory` and `cleanups.publicGet` queries. HTTPS in production; localhost HTTP allowed only in development.
  A 2.5-second timeout prevents a missing API blocking the page indefinitely.
- `ANDROID_DOWNLOAD_URL`: optional real HTTPS APK download. Leave unset until a
  tested binary exists. With no URL the page states that the Android pilot is being
  prepared. There are no invented store listings or automatic app launches.
- `SITE_URL`: optional public HTTPS origin for canonical and Open Graph URLs. Leave
  unset in local previews; set it to the actual website origin at deployment.

Impact failure/unconfigured states never claim zero work. Actual verified zero
values are shown as zero. Public data should contain real records; fictional demo
records must remain in staging. A production URL is not evidence the backend is
ready. The page does not fabricate counts, testimonials or before/after photographs.

Emoji artwork is Microsoft Fluent Emoji (MIT), as documented in the root README. The website uses the vector "Color" SVGs (the same artwork as the mobile app's 3D PNGs) so the large illustrations stay sharp at any size and screen density.
The MIT notice is included in `public/emoji/LICENSE`. Self-hosted font licenses are included in `public/fonts/` and the Fontsource dependencies.

Before publishing: configure a real canonical origin; verify download availability,
anonymous API responses, keyboard navigation, mobile menu, reduced motion, slow API
failure and narrow-screen wrapping. Any future public media must respect the app's
existing visibility rules. Do not add private addresses, phone numbers or receipts
to landing content or SSR data.


## Public cleanup and team browsing

Deploy the updated API before connecting the directories: the two added cleanup
queries provide stable 20-item pagination and an explicitly public detail projection.
No database migration is needed. Existing mobile queries and membership actions are
unchanged. Directories use commune filters and URL cursors; new filters and tabs
reset the cursor. Dates are displayed in `America/Port-au-Prince`.

The cleanup directory separates upcoming/active events from verified work. Old
unstarted planned events are excluded, while ongoing work remains visible. Team
pages reuse the existing public team queries and show aggregate membership, verified
cleanup and bag totals; no membership roster is fetched. The team's cleanup tabs use
the same public cleanup directory filtered by team. Team membership and event
registration remain separate explicit mobile actions.

Cleanup detail queries never return review notes, participant identities, account
state, household data or financial records. Evidence photos are exposed on these
pages only after verification. The web server validates and selects public response
fields again before serializing loader data, and never forwards incoming sessions.
Verified attendance totals exclude unconfirmed registrations. Missing photos have
an explicit fallback rather than illustrative evidence.

Empty results (200), invalid filters/cursors (400), missing details (404), and
unconfigured/unreachable APIs (503) remain distinct. Temporary failures have retry
links, `no-store` headers and noindex metadata. Public directory/detail responses
cache for up to 30 seconds; displayed statuses can therefore lag briefly. App actions
always require the mobile app's own latest eligibility checks. Canonical/share
metadata uses `SITE_URL` when configured; paginated and error pages are noindex.

Before release, verify anonymous browsing with the real API, cancelled/shared links,
commune filters, tied-date pagination, team links, failed public images, outage
recovery and mobile/keyboard navigation. Keep fictional browser fixtures outside the
live database and do not publish demo evidence as real cleanup results.


## Collection providers and impact

`/providers` reuses the existing anonymous provider list, which only includes approved
providers with eligible owners. Commune filtering resets the provider ID cursor.
`/providers/:id` uses `providers.get` with `accountId: null` and displays public service
areas, disposal policy and published plans only. The website selects presentation
fields again; owner/contact details, review history, account flags, plan revisions,
and payment information are never serialized. Draft, paused and archived plans are
excluded. Unsupported currencies or billing periods fail closed instead of being
shown as monthly HTG prices. Amounts are converted from minor units, schedules use
Haiti time, and each plan shows pickup days, bag limits, waste restrictions and terms.

Plan buttons explicitly open the provider page in the mobile app, where users select
their plan and address. They do not submit a subscription or payment. The page explains
provider acceptance, verified Lakay payment and the difference between a schedule
preview and confirmed service. Provider approval is not described as licensing or a
service guarantee. No new API procedure, payment integration or migration is needed
for provider browsing.

`/impact` combines `impact.summary` with the existing verified cleanup directory.
Totals remain national; the commune filter applies only to the gallery. Unique
participants, verified cleanup counts, bag totals and cleaned reports are labeled
separately. The page does not claim that a historically cleaned place is still clean.
Summary and gallery failures remain independent: available results still render,
while the response is 503 with no-store/noindex if either source is unavailable.
Gallery pagination and photo fallbacks reuse the cleanup directory behavior.

Release checks include provider pagination and commune filtering; anonymous access
to approved versus draft/suspended providers; published versus paused plans; HTG
minor-unit prices and Haiti pickup windows; no-plan/empty/404/503 states; impact
filter scope and unique-person labels; narrow screens and app-link fallbacks. Local
fixtures must remain fictional and separate from production.
