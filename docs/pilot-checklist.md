# Lakay end-to-end pilot checklist

Status: **not yet executed on physical phones**. Software tests and exports do not
check SMS delivery, native permissions, background reminders or installation.
Use the [production runbook](production-runbook.md) for preparation.

## Release record

| Item | Value / evidence |
| --- | --- |
| Date / pilot lead / neighborhood | To fill |
| APK build ID and EAS link | Pending explicit source-upload approval and successful build |
| APK SHA-256 / app version / version code | To fill after downloading the APK |
| Source commit and any uncommitted archive changes | To fill |
| API origin | `https://api.lakay.app` for the configured preview |
| API deployment version / D1 migration level | To fill; migrations through `0016` required |
| Backend classification | Staging for fictional financial rehearsals, live for real records only |
| Phone models / Android versions / carriers | To fill |
| Known issues and support contact | To fill |

For every check, record tester, time, observed result and evidence. Use **PASS**,
**FAIL** or **BLOCKED**; unchecked is not passed. Redact phone numbers, OTPs, bank
references, credentials and private receipt/proof contents from shared evidence.

## 1. Go/no-go prerequisites

- [ ] API TLS is valid; `/health` returns HTTP 200 and `{"ok":true}`.
- [ ] The intended D1 database and distinct photo/private receipt buckets are bound.
- [ ] Migrations are applied, community reference data exists, foreign-key check is clean.
- [ ] Production secrets are configured; no test OTP logging fallback exists.
- [ ] Private bucket has no r2.dev/public domain. Anonymous/private-file access is denied.
- [ ] A backup exists and restoration has been rehearsed in a separate database.
- [ ] Error/health and SMS usage monitoring have a named owner.
- [ ] Two distinct trusted admins are available for independent review.
- [ ] Tester contact/support, consent and data-handling expectations are explained.
- [ ] Fictional money exercises target disposable staging, never the live ledger.

## 2. Installation and authentication

Use at least three normal accounts (organizer O and participants P1/P2), plus
independent admin accounts A/B. Keep real OTPs private.

- [ ] Install the downloaded APK on physical Android phones; verify application ID `app.lakay` and version code.
- [ ] Start without Expo Go or Metro. Verify network requests use the intended HTTPS API.
- [ ] On Wi-Fi and mobile data, request and receive an SMS on the intended Haitian carriers.
- [ ] Correct OTP signs in; incorrect/expired OTP is rejected; repeated requests are limited.
- [ ] Sign out and sign back in; sessions and onboarding work after app restart.
- [ ] Switching accounts does not expose the previous user's private claims, receipts, payouts or queued work.
- [ ] Deny camera/location/photo/notification permissions; each flow explains recovery without crashing.

## 3. Report and offline recovery

- [ ] O chooses the correct commune, reports a real test location with a fresh photo and coordinates.
- [ ] Map/list/detail and another account show the same report and image.
- [ ] With airplane mode enabled, queue a report, close/reopen the app, restore connectivity and flush it once.
- [ ] Retry a timed-out submission: exactly one report appears.
- [ ] Invalid/duplicate proof is rejected with a useful message.
- [ ] Account switch/sign-out does not upload another account's queued report.

## 4. Teams, invitations and recurring schedules

- [ ] O creates a neighborhood team; P1/P2 open its shared team page and join.
- [ ] Open invitations from another app/browser. Installed APK reaches the correct cleanup; the shared team page opens the intended team.
- [ ] With the APK absent, the invitation preview remains readable and does not silently enroll a user.
- [ ] Team owner promotes/demotes an organizer; removed members cannot organize or self-rejoin.
- [ ] Publish a team-linked cleanup; membership alone does not enroll participants.
- [ ] Weekly/monthly schedule previews show Haiti time. Saving a schedule creates no event or attendance.
- [ ] Explicit publication creates one event even after retry; pause/end affects future publication only.

## 5. Join, reminders and cleanup proof

- [ ] P1/P2 join the event. Allow notifications and enable its reminder.
- [ ] In a closed/locked app, the reminder appears at the expected time and opens the right cleanup.
- [ ] Leaving/cancelling disables the applicable reminder; account switch does not leak another user's reminder.
- [ ] Near the site, O captures BEFORE proof and starts the cleanup; distant/early actions are rejected.
- [ ] P1/P2 confirm presence on site; O adds AFTER proof, bags and the waste destination.
- [ ] Participant consensus or an independent admin verifies the cleanup once; points are not duplicated.
- [ ] Rejection records a reason and does not award verification points.
- [ ] Gallery/impact/team totals and before/after images reflect the result.
- [ ] Joining asks for notification permission once; refusing still leaves the inbox usable.
- [ ] After O submits, an unconfirmed participant gets "Konfime ou te la" with the app closed; the tap opens the cleanup.
- [ ] On verification, O/P1/P2 (except whoever verified) and the reporter are notified once; a rejection reaches O with its reason.
- [ ] The Home bell shows the unread count; opening an item marks it read; "make all read" clears it.
- [ ] After sign-out, the phone receives nothing more for that account; signing in as another account moves it.

## 6. Help, pickup and place updates

- [ ] A participant offers supplies/time/transport, updates the offer and withdraws it.
- [ ] Organizer records a pickup need and coordination details; authorized participants can follow progress.
- [ ] Following a place produces relevant in-app updates without exposing private contacts.
- [ ] A fresh report that a cleaned place is dirty again preserves the earlier cleanup and history.

## 7. Campaign budgets and claims

Use staged test events where needed: campaigns must be approved before the cleanup
starts, while claim submission requires verified cleanup proof.

- [ ] O drafts a campaign with expense and compensation lines, named proposed recipients and completion criteria.
- [ ] Admin A reviews the budget; affiliated users cannot approve their own campaign.
- [ ] Submitted/approved budgets are locked; rejection and corrected resubmission preserve history.
- [ ] After cleanup verification, O creates expense/compensation claims within those budget lines.
- [ ] Expense submission requires a readable private receipt; camera and photo-library uploads both work on the phone.
- [ ] Individual compensation checks attendance; team representatives are clearly named.
- [ ] Admin A reduces or approves allocations, or requests corrections with a reason.
- [ ] Wrong account, missing evidence, over-budget amount, stale version and duplicate receipt are rejected.
- [ ] Anonymous/unrelated users cannot see private claim details or receipt bytes.

## 8. Contribution and payout rehearsal — staging only

These are fictional bookkeeping exercises, not instructions to transfer real money.
Do not create fictional sent-payout records in the live ledger: they are immutable.

- [ ] Admin B records a staging contribution with provider, unique reference, actual rehearsal date/time and explanation.
- [ ] Campaign received/available totals change by the entered amount; donor identity/reference remain admin-only.
- [ ] An operating-fund contribution never increases a cleanup campaign's available balance.
- [ ] Prepare a partial payout to an approved recipient. Available funds and that recipient's remainder decrease once.
- [ ] Double-tap/retry does not create another record. Two concurrent reservations cannot overspend funds or the approved allocation.
- [ ] Cancel an unpaid draft with a reason; both reservations are released. Its history remains.
- [ ] Reverse an erroneous unused contribution; reversing spent/reserved funds is rejected.
- [ ] Upload a staged private payment proof; marking paid without proof is rejected.
- [ ] Record a staged payment reference/date. Reserved moves to recorded-paid without a second balance deduction.
- [ ] Duplicate payment reference and reused active proof are rejected. Admin cannot record a payment to themselves.
- [ ] Recipient opens **Peman pou mwen**, views their private proof and confirms the exact partial amount.
- [ ] Another user/admin cannot confirm on behalf of that recipient or view the recipient's proof without authorization.
- [ ] Recipient reports a problem with a reason; funds remain counted as spent.
- [ ] Admin adds follow-up notes; only the recipient confirms a resolved dispute with an explanation.
- [ ] Team representative confirmation is not presented as proof of distribution to all members.

## 9. Failure and privacy checks

- [ ] Network loss during uploads/submission shows a retryable state and does not duplicate records.
- [ ] Reopening the app after interruption shows the server's actual state.
- [ ] Removing a role/membership prevents new privileged operations.
- [ ] Private files are inaccessible anonymously and from untrusted browser origins; cache headers are `private, no-store`.
- [ ] Public pages expose aggregate financial totals, not donor names, references or private proof URLs.
- [ ] Logs/shared screenshots/build archives contain no secrets or private evidence.
- [ ] Known limitations are explained: no automatic transfers/refunds, no sent-payment reversal, no bank reconciliation, no operating-expense accounting.

## 10. Collection provider directory (current phase)

- [ ] Owner creates a business with a private phone, disposal description and specific covered neighborhoods.
- [ ] Draft/submitted/rejected businesses stay hidden from unrelated users and anonymous direct links.
- [ ] An independent admin requests corrections, then approves a corrected submission with a recorded reason.
- [ ] Admin owners cannot approve their own service; ordinary users cannot reach private review data.
- [ ] Owner drafts and publishes an HTG monthly plan with collection days, Haiti arrival windows, bag allowance and terms.
- [ ] Public directory filters by covered commune; public detail shows only published plans and no private phone/history.
- [ ] Editing coverage hides the whole business until reapproval; suspending also hides every published plan.
- [ ] Plan edits return to draft; pause hides a plan; archival prevents editing or republishing.
- [ ] UI allows subscription requests and clearly states that external payment verification is required before activation; appointment booking is not open yet.

## 11. Household enrollment (no payment or activation)

- [ ] Customer saves a private address with a pickup pin, contact and access instructions; GPS denial still permits manual selection.
- [ ] Another account cannot list or edit that address; public map/directory never exposes the location.
- [ ] Customer chooses a published plan and covered address, reviews the exact terms/start date, and explicitly agrees to share the address.
- [ ] Retry/double-tap creates one request; another open request for the same address/provider is rejected.
- [ ] Only that provider owner can inspect and accept/decline the request; unrelated admins cannot read household details.
- [ ] Provider confirms coverage and capacity; acceptance changes status to awaiting payment and creates no jobs, charges or notifications.
- [ ] Both parties see tentative Haiti-time schedule windows with an explicit not-active/not-confirmed notice.
- [ ] Changing the published offer or suspending the provider blocks acceptance/preview without overwriting the saved price or terms.
- [ ] Open requests prevent address edits/archival; after cancellation, edits leave old request snapshots intact.
- [ ] Concurrent acceptance/cancellation preserves one decision and an accurate history.

## 12. Pilot decision and follow-up

- [ ] All blocking defects are fixed and retested; the known-good APK and API version are recorded.
- [ ] Staging financial rehearsal data is kept separate from live contributions and payouts.
- [ ] Testers know who can resolve access, pickup, evidence and payment-record disputes.
- [ ] First live pilot is limited to one neighborhood and a small named group.
- [ ] Record attendance, successful waste collection, return for a second cleanup, crashes, SMS failures and unresolved disputes.
- [ ] Agree who watches health/errors and reconciles real external transactions with recorded balances.
- [ ] Decide expand / repeat / stop, with the owner, date and unresolved issues written down.

Pilot sign-off: **pending**. Do not mark it passed from automated test or build output alone.


## Commercial billing pilot (synthetic transfers first)

- [ ] Configure a dedicated commercial receiving channel, separate from donations; assign two independent admins and document missed-service/refund handling.
- [ ] Issue a future monthly invoice from accepted terms; verify gross = 10% Lakay + 90% company, with exact centime totals.
- [ ] Company accepts fee/period, then customer accepts. Attempt early/partial payment reporting and verify rejection.
- [ ] Report a fictional full payment and attach JPEG proof. Verify other customers/company cannot read payer proof; recorder/uploader cannot approve it.
- [ ] Independently check actual receipt for real payments. Verify exactly one set of pickups appears; retry must not duplicate jobs.
- [ ] Before confirmation, company available earnings remain zero. Test camera/GPS on a real phone, excessive bags, wrong location and late completion.
- [ ] Customer disputes a completed pickup; independent admin resolves it. Confirm only confirmed work releases 90% and earns Lakay's fee.
- [ ] Request payout, reject self-approval, approve independently, attach transfer proof and record fictional sent transfer; only company recipient confirms.
- [ ] Dispute sent payout and verify it stays spent. Cancel an unsent reservation and verify availability returns.
- [ ] Verify household/commercial transfers never change cleanup campaign balances; reject a reused monetary reference/evidence.
- [ ] Correct an unearned erroneous receipt with another admin; verify preserved history, void invoice and cancelled jobs. Verify correction is blocked after earnings.
- [ ] Check paid/upcoming/expired household status, no automatic renewal, no refund/transfer claims, and retained held funds for missed work.
