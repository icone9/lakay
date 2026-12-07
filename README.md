# Lakay 🇭🇹

> **Lakay nou. Responsablite nou.** Report trash, organize cleanups, prove them with
> before/after photos, and earn status for your community.

Working name. The MVP covers sign-in by phone, hotspot reports (offline-first), a map,
cleanup events, before/after verification, server-side points and leaderboards.

```
apps/mobile    Expo SDK 58 · Expo Router · NativeWind · tRPC client · Kreyòl
apps/api       Hono · tRPC · better-auth (phone OTP) · runs on Node (dev) or Cloudflare Workers
packages/db    Drizzle schema for Cloudflare D1 · migrations · pure game rules (shared)
```

## Run it locally (no accounts needed)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # then set AUTH_SECRET (openssl rand -base64 32)
pnpm db:migrate && pnpm db:seed             # creates local D1 tables + communities
pnpm dev:api                                # http://localhost:3101
pnpm dev:mobile                             # scan the QR with Expo Go
```

- Lakay uses its own ports (API **3101**, Metro **8082**) so it runs alongside KMarkets
  (3001 / 8081) without clashing.
- Preview scripts hide Expo’s floating Tools button with `EXPO_NO_DEV_MENU=1`.
  Reopen the app from the new QR code to apply this; a hot reload keeps the old launch options.
  Shake the device or use the CLI shortcuts to open developer tools when needed.
- The phone finds the API automatically, using Metro's LAN IP on port 3101. Set
  `EXPO_PUBLIC_API_URL` to override that.
- **The sign-in code is printed in the API terminal**: `📱 SMS to +509…: Lakay: kòd ou se 123456`.
  Nothing is sent by SMS until the Twilio env vars are set.
- Verifying a cleanup for real takes 3 accounts (an organizer and 2 participants) near each
  other. The whole flow is also covered by `apps/api/src/cleanup-flow.test.ts` (`pnpm test`).
- **Demo content:** `pnpm db:seed-demo` fills the local DB with people, hotspots and cleanups
  in every state (sign in as `+509 3700 0001`). It always targets local D1.
- **Design preview without a phone:** `EXPO_PUBLIC_API_URL=http://localhost:3101 pnpm -F @lakay/mobile web`
  runs the app in a browser, real map included.
- To make yourself an admin (approve/reject cleanups):
  `pnpm -F @lakay/api exec wrangler d1 execute DB --local --command="update users set role='admin' where phone_number='+509…'"`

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

## Cleanup help and pickup coordination

Cleanup detail pages now let neighbors offer **time, bags, gloves, tools, or transport**
without joining as attendees. Each person has one offer per category. Organizers accept
or decline offers; authors can edit or withdraw them. An organizer’s own contribution
is confirmed immediately. When a helper edits an accepted offer, the organizer must
accept it again. Free-text offer details are visible only to the author and organizer;
accepted names and categories are public. Offers do not award points.

Organizers can arrange a pickup with a collector/team, Haiti-local date and time, a
collection point, and a destination. The public plan moves from **needed → scheduled →
collected**. A scheduled plan can be edited or cleared before collection. Collection is
an organizer declaration; it does not replace photo evidence, verification, or the points
rules. Transport help stays available after a submitted/verified cleanup if bags were
reported as waiting. Previously completed cleanups with recorded disposal are preserved.

Apply migration `0004_cleanup_coordination.sql` before running the updated API:
`pnpm -F @lakay/db db:migrate` for local D1. For production, apply the pending migrations
with Wrangler's `--remote` flag before deploying the API and app. Plans and offers have
version checks, so simultaneous edits require refreshing rather than overwriting a newer
commitment. This coordinates people inside Lakay; it does not dispatch a collection service.

## Following a place

Residents can follow/unfollow a reported spot, view its public timeline, and see unread
updates from **Kote m ap swiv** on the home screen. Updates cover planned/started/verified
cleanups, cancellation/rejection, pickup arrangements, and collection. Timeline entries
link to the relevant cleanup so followers can join or offer help. Read state is per
account and place; acknowledging a displayed update does not consume newer arrivals.
Following starts with existing history marked read, and retries do not reset unread
updates. Accounts can follow up to 100 places. Updates appear inside Lakay and refresh
on app resume, pull-to-refresh, and every 30 seconds while the app is open.

**Fatra retounen la a?** opens the camera-report flow for a cleaned occurrence. A return
report requires an unused, owned photo uploaded within 24 hours with GPS within 100 m
of the place. It creates a new occurrence linked to the original place, preserving prior
evidence, followers, and points. Ordinary reports within 30 m of a cleaned spot also
continue its history. Concurrent returns share one successor, and map pins show the
latest occurrence. The offline queue preserves this link and reuses uploaded evidence
when a submission is retried. Following and submitting a return report award no points.

Migration `0005_place_following.sql` adds subscriptions, occurrence links, and a durable
public event log. It backfills known history and installs SQLite triggers so milestones
commit with source changes. Private contribution details never enter the event log.
Preserve these custom triggers when future migrations alter reports, cleanups, or pickup
plans; Drizzle's generated snapshot does not describe them. Apply the migration before
running the updated API, using local D1 for development or `--remote` during deployment.

## Go live on Cloudflare D1 + Workers

```bash
cd apps/api
pnpm exec wrangler d1 create lakay
# Copy the returned database_id into wrangler.jsonc's DB binding.
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler r2 bucket create lakay-photos
pnpm exec wrangler secret put AUTH_SECRET
# Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM for real SMS.
pnpm exec wrangler deploy
```

D1 is supplied through the `DB` binding; no database URL or token is needed by the
Worker. Drizzle generates SQLite migrations (`pnpm db:generate`); Wrangler applies
them. `pnpm db:migrate` and the seed commands target local D1 only. Local data is in
`apps/api/.wrangler/state/v3`, shared by the Node development server and Wrangler.
`pnpm db:studio` opens Drizzle Studio against remote D1; set
`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID`, and `CLOUDFLARE_D1_TOKEN`
(a token with D1 edit permissions) in `apps/api/.env` first. For production community data, export
only the `communities` table from local D1 and import it into remote D1:

```bash
pnpm -F @lakay/api exec wrangler d1 export DB --local --table=communities --no-schema --output=/tmp/lakay-communities.sql
pnpm -F @lakay/api exec wrangler d1 execute DB --remote --file=/tmp/lakay-communities.sql
```

Existing libSQL/Turso data is not copied automatically. Export and validate any
existing data separately before switching production. Then build the app with
`EXPO_PUBLIC_API_URL=https://api.lakay.app`.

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

## Invitations, reminders, and admin review

- **Invite a neighbor:** planned/active cleanup details share an HTTP link to
  `/invite/:id` on the API. Anyone can read the time (Haiti timezone), meeting point,
  and description without signing in. The page opens the installed app using
  `lakay://cleanup/:id`; set `WEB_APP_URL` on the API for an additional web-client link.
  A participant returns to the cleanup after phone sign-in and onboarding.
- **Calendar fallback:** `/invite/:id.ics` downloads an event with a one-hour alert.
  Importing it does not join the cleanup; imported calendar events do not receive
  later cancellation/date changes automatically.
- **Device reminders:** joined participants and organizers can tap “Raple m” for
  alerts 24 hours and one hour before a future cleanup. Permission is requested only
  on that tap. Preferences are per account/device. Leaving, cancellation, changed
  dates, and completed cleanups remove/replace pending alerts when the app next
  fetches fresh data (including on resume). Signing out clears pending Lakay alerts.
  No remote push or background cancellation delivery is included. Web users can use
  the calendar download. Rebuild installed native development apps after adding
  `expo-notifications`.
- **Review queue:** admins open “Espas administratè” from Profile or `/admin`.
  Submitted cleanups show before/after proof and participant confirmations. An admin
  can approve (awarding the existing points) or reject with a 5–500 character reason
  visible on the cleanup. Decisions record reviewer/time; admins cannot review
  their own cleanups, and a stale decision cannot overwrite another decision.

Apply the new migration with `pnpm db:migrate` locally, and
`pnpm -F @lakay/api exec wrangler d1 migrations apply DB --remote` before deploying.

## Neighborhood teams

Open **Ekip katye** from Home to discover public teams, view your memberships,
or create a team with a name, description, and commune. Team names, descriptions,
member names, roles, and cleanup history are public; private contact details are
never included in the roster. Team invitations use `/invite/team/:id` and
`lakay://teams/:id`; set `WEB_APP_URL` for the web alternative.

The owner can edit team details, promote/demote organizers, remove members, and
transfer ownership to an active member. Owners must transfer responsibility before
leaving. Removed accounts cannot rejoin until the owner allows them back; allowing
someone back does not enroll them automatically. Joining requires a completed
profile. Limits are 10 owned teams, 100 active memberships per account, and 500 active
members per team. Creation retries reuse a client ID; stale role/ownership edits are
rejected.

Owners and organizers can select their team when creating a cleanup. Team pages
show upcoming cleanups and past results, with totals from verified work only.
Membership never joins an event, awards points, or schedules reminders: people
still register for each cleanup separately. The individual cleanup organizer keeps
responsibility for attendance, proof, cancellation, and pickup coordination even if
they leave the team later. Other team leaders cannot take over their events.
Recurring schedules are described below. Events require explicit publication by an
organizer; no background event generation runs.

Apply migration `0006_neighborhood_teams.sql` locally with `pnpm db:migrate` and to
remote D1 before deploying the API. This migration adds tables and a nullable team
link; existing cleanups continue to work without a team.

## Recurring team cleanup schedules

Team owners and active organizers can add a weekly schedule or a monthly schedule
(first, second, third, fourth, or last weekday), with a Haiti local time, start date,
optional inclusive end date, meeting-point description, and map location. A team can
keep up to 10 active/paused schedules. The editor and team page preview the next three
dates. Daylight-saving changes preserve local hours: nonexistent hours are skipped,
and repeated hours use the first occurrence.

Saving a schedule creates no cleanup or attendance. An organizer reviews a date,
then publishes it as an ordinary team cleanup (up to 180 days ahead). The person who
publishes becomes that event's organizer and sole initial attendee. Everyone else
joins separately; existing invitations, reminders, proof, pickup coordination, and
verification work as before. The normal limit of three planned/active cleanups per
organizer still applies. There is no cron job or automatic publication.

Each schedule/local-date pair can publish only once, including cancelled events.
Concurrent publication and network retries return the existing cleanup. Edits and
status changes reject stale versions and recheck current team permissions in the
write. Editing a schedule affects only unpublished dates. Pause/resume controls
future publication, and ending a schedule is permanent. Neither operation changes
or cancels already-published cleanups; manage those on their individual pages.

Apply migration `0007_recurring_team_schedules.sql` to D1 before deploying the API.
It adds reusable schedule templates and nullable cleanup links while preserving
existing cleanups and place-update triggers.

## Remaining roadmap

Sponsors and rewards, community challenges, and remote
push notifications remain future work. Pickup coordination, place following,
reports of returning trash, basic badges, and admin cleanup review are built.

Before expanding further, run a pilot in one neighborhood and measure whether
people return for a second cleanup and whether collection happens as planned.

## Cleanup campaign budgets and review

Team owners and active organizers can prepare a campaign for a future, planned,
team-linked cleanup from the team page or cleanup details. Each cleanup has one
campaign (create retries return that campaign). Amounts are fixed in HTG and stored
as integer centimes, with separate expense and verified-work compensation totals.
A budget has 1–20 positive line items and a maximum total of 1,000,000 HTG. Each
line names a proposed supplier, individual or team representative; these names are
private to authorized organizers, the creator and admins. They are proposals, not
verified payment recipients. Never enter account details in a campaign.

Drafts and rejected requests can be edited, then explicitly submitted. Submitted
and approved budgets are locked. Admins see a paginated campaign queue alongside
cleanup proof reviews; they approve the plan or request corrections with a reason.
Creators, current team members/owners, cleanup organizers and enrolled participants
cannot review their own affiliated campaign. Approval and submission require that
the cleanup is still planned and in the future. Rejection and withdrawal remain
possible after cancellation. Withdrawal is final for that cleanup's campaign.

Approved campaign plans appear on the public team and cleanup pages. Drafts,
review notes, recipient names and history are not public. Version guards protect
concurrent edits/decisions; budget totals, status and append-only history (including
budget snapshots on creation/edit) are updated together in one D1 write. Edit and
submission limits reserve room for final review and withdrawal.

This phase does **not** collect donations, track money received, verify recipients,
promise compensation, or authorize/process payouts. No payment credentials or
bank details are stored. Approval is for the proposed campaign plan only; cleanup
proof verification stays separate. Online donations, sponsorship recognition, payment processing, full financial
accounting and refunds remain later phases. Claim review and manual bookkeeping
are described below.

Apply `0008_cleanup_campaigns.sql` to D1 before deploying the API; it adds one table
and indexes and does not change existing cleanup verification or place-update triggers.

## Expense claims and compensation review

Approved campaigns have one private claim per budget line. Active team owners and
organizers can save a draft, identify up to 20 recipients by Lakay account, split
the amount in HTG centimes, and explain the expense/work. The requested total may
not exceed that line's approved budget. Creation retries return the existing claim
without replacing its contents. Approved claims are final; a reduced approval does
not create another claim for the remaining balance.

Expense claims need at least one receipt. Both expense and compensation submissions
require the cleanup to be verified, with distinct before/after photos and a declared
waste destination. This phase handles reimbursement after verification, not advances.
Individual compensation requires confirmed attendance (or the cleanup organizer).
Team payments identify one or more active member representatives; approval does not
prove those representatives distributed money to the rest of the group. Recipients
must have a Lakay account; direct payments to external suppliers are not implemented.

Admins review receipts, existing cleanup evidence, and recipient allocations in
**Revizyon**. They can approve each requested amount or reduce it (including zero
for some recipients), or request corrections with a reason. They cannot increase
amounts, substitute recipients, review claims they prepared, claims naming them
(including historical allocations), or claims for their current team/participated
cleanup. A reviewer can review a corrected resubmission of their previous rejection.
Campaign status, evidence, recipient eligibility and reviewer independence are
rechecked inside the write. Version guards serialize submissions, receipt uploads,
edits and decisions. Rejected requests may be corrected and resubmitted; snapshots
and decisions remain in the history. Approval means reviewed amount, **not paid**.

Claims and receipts are visible only to admins, current team organizers, the claim
creator and named recipients. They are not exposed by public campaign/cleanup APIs.
Up to five JPEG receipt images (4 MB each) can be photographed or selected from the
library; the client compresses/normalizes them and strips metadata. Attachments are
retained for the audit trail. Byte-identical uploads retry safely and cannot be
reused on another claim. Receipt downloads require an active authorized session,
reject untrusted browser origins and use `private, no-store` caching. Public media
routes accept only public `photos/` keys.

**Storage setup:** create a separate R2 bucket named `lakay-receipts` for the
`RECEIPTS` Worker binding in `apps/api/wrangler.jsonc`. Keep both its r2.dev endpoint
and custom public domains disabled. Never point this binding at the public PHOTOS
bucket or set a receipt CDN URL. Without the binding, receipt upload fails closed.
The Node server uses the git-ignored `apps/api/private-receipts/` folder, separate
from public uploads. An interrupted upload may leave an unreferenced private object;
object cleanup and retention policies are future operational work.

Apply `0009_campaign_claims.sql` before deploying the API. It adds claims and private
receipt metadata without altering cleanup verification or place-update triggers.
The claim-review phase adds no transfers, payout credentials or payment processing.
The following section adds contribution and manual payout records.

## Contributions, campaign balances and manual payouts

This phase is **bookkeeping for money received or paid outside Lakay**, not a
payment gateway, bank balance feed, or authorization to transfer money. All records
are in HTG centimes. Admins use **Kontribisyon ak peman manyèl** from the review
screen to select a campaign or the separate Lakay operating-contribution account.
Operating contributions cannot fund cleanup payouts; operating expenses are not
tracked by this version. Record the amount actually received, with its provider,
transaction/receipt reference, Haiti date/time, explanation and optional private
donor name. Dates cannot be in the future. Each entry is positive, up to 1,000,000
HTG; larger or different-currency accounting is not handled automatically.

Approved campaign pages expose only aggregate recorded contributions, reserved,
paid, confirmed, disputed and available amounts. Donor identities and contribution
references/history remain admin-only. Current team organizers can view their
campaign's balance and payout metadata. These manually entered totals are not a
verified bank balance or a guarantee of cash in custody.

For an independently approved claim, admins can prepare partial payouts to its
named recipients. A draft reserves both campaign funds and the remaining approved
recipient allocation. Conditional D1 inserts recheck available funds, recipient
caps, claim approval, campaign approval, cleanup proof and account suspension in
one write, preventing concurrent reservations from overspending the ledger.
An admin cannot prepare, attach proof to, or mark a payment to themselves; another
admin must handle their payout. Client nonces make retried contributions and
reservations idempotent; changing financial fields under the same nonce conflicts.

Before marking a draft paid, attach at least one private JPEG proof and record the
actual provider, transaction reference, date/time and explanation. This changes
reserved funds to recorded paid funds without deducting them a second time. A
previously reserved transfer that already happened can still be recorded after a
campaign closes, so the ledger reflects reality; closed campaigns cannot receive
new contributions or reservations. Do not make new transfers for closed campaigns.
References are normalized (Unicode normalization, case, spaces and hyphens) and
uniquely checked per method/provider, including cross-checks between incoming and
outgoing transactions. These checks do not detect arbitrary reference aliases,
forged evidence, or unreported external spending; manual reconciliation is still
necessary.

Recipients find **Peman pou mwen** in Profile. Only the named recipient can confirm
receipt or report a problem. They can dispute a previous confirmation and later
confirm a resolved dispute with an explanation. Disputed payments remain spent;
admin notes or recipient responses never release money. Confirmation for a team
representative means receipt by that representative, not distribution to members.
Admins can add follow-up notes but cannot confirm on behalf of a recipient.

Only unsent drafts can be cancelled to release their reservation. Erroneous
contribution records can be reversed with a reason only while their entire amount
is available; their original values and history remain, and a corrected entry can
reuse that reference after reversal. Recorded/sent payout amounts and references
are immutable. Automatic refunds, reversals of sent payouts, chargebacks, and
bank reconciliation are not implemented: investigate disputes and retain the
record rather than treating a complaint as returned funds. No records are deleted
or silently reassigned between operating and cleanup funds.

Payment proofs reuse the **private RECEIPTS bucket** configured in the previous
phase. They have authenticated `/api/payment-proofs/file/:id` URLs, never public R2
or CDN URLs, and are visible only to admins and that payout's recipient. Team
membership or access to the underlying claim alone does not grant proof access.
Up to three JPEG images (4 MB each) are accepted. Byte-identical proof cannot back
two active payouts; proof on a cancelled, unsent draft can be reused when correcting
that draft's replacement. Uploads serialize with payout revisions; stale edits and
decisions cannot overwrite the audit history. The existing private-file cleanup
and retention considerations also apply to these objects.

Apply `0010_contribution_tracking_manual_payouts.sql` before deploying the API.
It adds three tables/indexes, preserves existing cleanup and place-update behavior,
and needs no new bucket or payment-provider credentials.

## Collection providers and plans

Open **Koleksyon fatra** from Home or Profile (`/providers`). An existing Lakay account
can create up to five owner-managed businesses. A business profile contains its name,
description, private Haitian business phone, declared disposal method/destination,
and up to twenty service areas. Each area selects a real commune and describes the
specific neighborhoods/limits; listing a commune does not promise full coverage.
Businesses are separate from volunteer teams and sponsored cleanup funds.

Profiles start as drafts. Owners submit them; a different admin reviews them in
**Revize sèvis koleksyon** (`/admin/providers`). Admins approve, request corrections,
suspend approved services, or reopen suspended profiles for a new review. A reason
is required and every profile revision/decision keeps a private snapshot. Approval
means a Lakay profile review, not a license or a guarantee of service. Reviewers should
contact the provider and check its declared destination and coverage before approval.
Owners cannot approve their own business or remove a suspension. Editing profile or
coverage returns it to draft and hides the business and all plans until reapproved.
Banned owners' businesses also disappear from public results.

Owners can draft up to fifty plans per business (archived plans count). Plans specify
a monthly HTG price stored in integer centimes, weekly collection days, a same-day
arrival window in Haiti time, bags per pickup, accepted/excluded waste, and terms for
cancellation, missed pickups and extra charges. Publishing requires an approved
business. Editing a plan returns it to draft; owners can pause or permanently archive
it. Archived plans cannot be edited or republished. All plans cover the business's
stated service areas. Public visitors see approved businesses and published plans;
private contacts, draft plans and review history stay with the owner/admins. Lists
use cursor pagination; version guards prevent stale edits and review races; creation
retries retain the original records rather than replacing them.

Apply `0011_collection_providers.sql` before using these screens or deploying this
API version. The catalog does not activate paid service. Household enrollment is
described below; online checkout and appointment booking remain future phases. Commercial billing,
pickup jobs, earnings and manual payouts are described below. Commercial plans do not generate volunteer
cleanup points/reminders. Commercial billing preserves accepted terms and keeps a separate service ledger
from donations.

Local smoke test: create a provider with a covered commune, confirm it is hidden from
another account, submit it, reject/correct/resubmit with an independent admin, approve,
publish a plan and check the public detail page. Then edit coverage or suspend the
provider and confirm both directory and direct links hide the service. Verify that
private phone/history never appear publicly and archived plans cannot be restored.


## Household addresses and subscription requests

Open **Koleksyon lakay mwen** from Profile or the collection directory. Customers can
save up to twenty private household addresses (archived addresses count), including
contact, street, access instructions, commune and exact pickup pin. Choose the pin
on the map, use foreground GPS while at the property, or enter coordinates manually
if tiles/GPS are unavailable. No address becomes a public map report. Only its owner
can list/edit/archive an address. An open request prevents address edits or archival;
cancel the open request first. Historical request snapshots retain the original
address even after a later edit or archival.

On a published plan from an approved provider, **Mande abònman sa a** lets a customer
choose an active address in a declared service commune and a requested start date
within the next 180 days. The customer explicitly agrees to the displayed terms and
to sharing contact/location/access instructions with the selected provider owner.
Commune coverage is a preliminary filter: the provider must still check the specific
neighborhood, pin, access and collection capacity. Provider owners cannot request
their own service. A household can have one open request per address/provider,
up to ten open requests and ten new requests per Haiti day. Client IDs deduplicate
retries without replacing any already-consented snapshot.

Requests preserve the exact plan price/terms, provider coverage/disposal description,
address and requested start date. Edits or review changes cannot silently replace
these snapshots. Providers open **Demann kliyan yo** on their business profile, inspect
the private request, and explicitly confirm coverage and capacity before accepting.
Capacity is an operator confirmation in this phase, not an automated route or slot
reservation. A changed/unpublished plan, unapproved provider, stale start date,
changed address or suspended account prevents acceptance. Revise a stale offer by
cancelling and submitting a newly reviewed request rather than changing agreed terms.

The only states are **requested → awaiting_payment / declined / cancelled**, and
**awaiting_payment → cancelled**. Both parties can cancel an open request with a
recorded reason; only the provider owner can accept or decline it. Version guards
serialize decisions with cancellation. Unrelated users, including unrelated admins,
cannot read private household requests. Selected provider owners retain access to
request history after closure; they cannot browse the customer's address book.

Acceptance is not payment or activation. While payment is pending, both parties can
see six tentative future collection windows, computed from the saved weekdays and
arrival times in `America/Port-au-Prince`. Dates roll forward while payment remains
pending, honor the requested start date and Haiti daylight-saving transitions, and
skip nonexistent time windows. If the live provider/plan is no longer eligible or
has changed since consent, preview is suppressed and a warning requests a fresh
review. Acceptance alone creates no invoice, confirmed pickup, charge, points or payout.
The separate billing workflow below verifies payment before creating pickup jobs.

Apply `0012_household_collection_requests.sql` before running this API. It adds the
two tables, retry/open-request indexes, immutable snapshot and state-transition
triggers, and the address lock for open requests. Preserve these custom triggers in
future migrations; Drizzle's JSON snapshot does not describe them. Paid periods are tracked on separate invoices, without overwriting enrollment
snapshots. Cancellation is blocked while an invoice is open or a paid period has
not ended; void unpaid invoices first.


## Customer billing, company earnings and manual payouts

Apply `0013_company_billing_and_payouts.sql` before starting this API. Preserve its
custom ledger, revision, state-transition, reference and evidence triggers in future
migrations. Company invoices/payments/pickups/payouts/documents are separate tables
from cleanup donations, expense claims and volunteer payouts. Cross-ledger reference
and proof checks prevent classifying the same transfer twice; balances never pool.
Private commercial JPEG evidence uses the authenticated company-documents API and
`company-service/` keys in the private RECEIPTS bucket, never public media URLs.

From Admin → **Bòdwo, resi ak peman konpayi**, issue a monthly invoice on an accepted
request with receiving instructions for a dedicated Lakay commercial service account.
Use a separate real receiving account/channel from cleanup donations: the software's
separate books do not physically segregate money in an external bank account. No
account number is invented or configured automatically. Two independent operators
are needed if an admin records a payment or prepares a company payout.

The invoice freezes the agreed monthly price and Haiti-time pickup windows. **10% is
Lakay's fee, deducted from the advertised price; 90% belongs to the company as pickups
are confirmed.** Integer centimes and remainder allocation preserve exact totals.
The company explicitly accepts its fee/period first, then the household accepts the
invoice. Customers pay externally, report the full payment and attach private proof.
An unaffiliated admin who neither recorded the payment nor uploaded its proof must
check the actual credit in the service account and confirm it before the first pickup
window. A screenshot alone is insufficient. Verification atomically creates each
pickup once. Pending or expired invoices never start service; prepare a fresh period
if verification is too late. No partial payments or automatic renewal in this version.

Company owners open **Lajan konpayi an** from their profile to see daily private pickup
addresses and balances. Record collection using a fresh camera photo, foreground GPS
within 250 m and bag count within the plan. Evidence can be captured from 12 hours
before the window, with up to three photos to replace stale evidence; completion
requires a photo from the last 24 hours. Reporting is allowed from the window's
start until 48 hours after its end. A completed report earns nothing until the household
confirms, or an independent admin resolves completed/disputed work. Missed and disputed
work remains held, including Lakay's unearned fee. Confirmed earnings are final in this
version; resolve uncertainty before confirming. Approval of a profile is not a service
guarantee, and photos/GPS are evidence for review, not fraud-proof verification.

Owners/admins can request a payout only against confirmed earnings. Requests reserve
the available amount atomically; an admin distinct from the creator and recipient
must approve. After making the external transfer, an admin attaches private proof and
records its reference/date. Only the snapshotted company owner confirms or disputes
receipt. This confirms company receipt, not distribution to every worker. Disputes
retain the spent amount; admins add follow-up notes and the recipient confirms resolution.
Cancellation releases an unsent reservation. Company funds cannot pay cleanup claims.

These screens record external transactions; they do not charge cards, initiate bank
transfers, reconcile bank statements, issue refunds or reverse sent payouts. A different
admin can correct an erroneous receipt verification only before any pickup has earned
money; this preserves history, voids the invoice and cancels its jobs, and is **not a
refund**. Unserved prepayments and refund cases need operator follow-up outside this
version. Do not onboard real customers until the dedicated receiving channel,
independent review staffing and refund/missed-service procedures are ready.


## Public website

`apps/web` is the Kreyòl-first React Router v8 website. Run `pnpm dev:web` for
`http://127.0.0.1:3005`, and `pnpm build:web` to build the server-rendered release.
The website includes the landing page, shared responsive header/footer, FAQ,
download-status page, public cleanup/team/provider directories and their detail pages,
and a verified impact page with national totals and a commune-filtered photo gallery.
Directories support commune filters and pagination; participation still opens the
mobile app. Web account features remain a separate milestone. The mobile app and existing API remain separate applications.

See [the web workspace README](apps/web/README.md) for configuration and validation.
Impact totals are optional public API data, never fabricated examples. Download
links stay unpublished until a real HTTPS Android artifact is configured. Production
hosting/deployment is not created by this change.
