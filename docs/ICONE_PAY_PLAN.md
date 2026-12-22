# Payments through Icone Pay — plan

**Status:** Phase 1 (invoice payments, API) built and tested against a fake gateway; not
yet run against Icone Pay's test endpoint (needs Lakay's keys). Phase 2 (mobile) built;
not yet tried on a phone. Phases 3 (online donations), 4 (MonCash payouts) and 5 (automatic renewal) built.
**Date:** 2026-12-21.
**Decision (owner, 2026-12-21):** every payment in the app, money in and money out, and
subscription management go through Icone Pay. Cash and bank stay possible as a manual
fallback, recorded the way they are today.
**Model:** KMarkets (`~/code/kmarkets`): `apps/web/app/lib/payment.server.ts`,
`apps/api/src/http/payments.ts`, `apps/web/app/routes/api.webhooks.moncash.ts`,
`apps/mobile/hooks/use-checkout.ts`. Copy its patterns (lazy client, `fetchFn` wrapper,
signed webhook, `openAuthSessionAsync`), not its business rules.
**SDK:** `icone-pay-sdk` 2.1.1. Money in: `initPayment`, `getTransaction`, `verifyWebhook`.
Money out: `getBalance`, `requestPayout`, `transferPayout`, `getPayout`.

## Every place money moves

| # | Flow | Today | With Icone Pay |
| --- | --- | --- | --- |
| 1 | **Household collection subscription** (monthly invoice to a provider): `company_invoices` / `company_payments` | Customer pays outside the app, reports a reference, an admin verifies | **Peye ak MonCash** on the invoice; the webhook verifies it. A **subscription screen** manages it |
| 2 | **Donations** to a cleanup campaign fund, or to Lakay operations: `fund_contributions` | Only an admin records them, after receiving cash or a transfer | Anyone signed in can **give online** from the campaign page; the webhook records it |
| 3 | **Payouts to collection providers**: `company_payouts` | Admin approves, sends money by hand, uploads proof (`markSent`) | After approval, **Voye ak MonCash** sends it to the owner's number; the webhook marks it sent |
| 4 | **Payouts to campaign claimants** (expenses, pay): `manual_payouts` | Same as 3 | Same as 3 |

All money lands in one Icone Pay balance for Lakay. Lakay's own ledgers (invoices, fund
accounts, company balances) stay the source of truth for whose money it is; Icone Pay is
the pipe and the vault.

## Decisions

1. **A separate Icone Pay app for Lakay.** Sharing KMarkets' app would mix two businesses'
   money, balances and webhooks.
2. **Subscriptions are managed by Lakay, paid through Icone Pay** (recommended), not
   Icone Pay's own subscription objects. Reasons:
   - Icone Pay sends no webhook for subscription changes (`WebhookEventName` is only
     `payment.*` and `payout.*`), so Lakay would have to poll to know who is paid.
   - MonCash subscriptions don't renew by themselves: each term is a new checkout
     (`renewSubscription`), which is the same as paying the month's invoice.
   - Lakay's invoice carries what Icone Pay's plan can't: the provider's consent, the plan
     version, pickup windows and the deadline before the first pickup.
   Each month is therefore one Lakay invoice paid with one `initPayment`.
3. **Who pays the Icone Pay fee.** Recommended for the pilot: Lakay absorbs it from its
   10% (`COMPANY_FEE_BPS`), so customers pay exactly the invoice. Donations: the fund
   receives what Icone Pay credits (`paymentAmount` less fees, once known).
4. **HTG only** (`paymentCurrency: "htg"`). Cards in USD later.
5. **Payout destination** is the recipient's MonCash number. Default: the phone number
   they signed in with, which they confirm (or change) before their first payout. A
   change is re-confirmed by SMS code.
6. **Payouts still need a human approval.** Icone Pay moves the money, but an admin who
   didn't create the request still approves it, as today.

## Shared building blocks (phase 1)

| File | Change |
| --- | --- |
| `apps/api/package.json` | `icone-pay-sdk` ^2.1.1 |
| `apps/api/src/lib/config.ts` | `ICONE_PAY_API_KEY`, `ICONE_PAY_SIGNING_SECRET` (`whsec_…`), `ICONE_PAY_MODE` (`test` \| `live`). Required in production; optional in development, where a fake gateway is used. |
| `apps/api/src/lib/payments.ts` (new) | `createPayments(config)`: the SDK client, built on first use, with `fetchFn: (i, init) => fetch(i, init)` (Workers fails with "Illegal invocation" otherwise). A `Payments` interface (`start`, `transaction`, `verify`, later `balance`, `payout`, `transfer`) so tests use a fake, like the notifier. |
| `packages/db/src/schema.ts` + migration | **`payment_attempts`**: `id`, `purpose` (`invoice` \| `contribution`), `targetId`, `payerId`, `amountMinor`, `targetVersion`, `orderId`, `status` (`started` \| `paid` \| `failed` \| `unapplied`), `resultId`, `createdAt`, `updatedAt`. Methods gain `online`; `company_payments.status` gains `unapplied`. |
| `apps/api/src/routes/icone-pay.ts` (new) | `POST /api/webhooks/icone-pay` and `GET /pay/return`. |
| `apps/api/src/services/online-payments.ts` (new) | Webhook handling and per-purpose settlement. |

### Starting a payment

The API creates the attempt first, fixing purpose, target, payer and amount, then calls
`initPayment` with `referenceId: "lk_{attemptId}"`, `amount: amountMinor / 100`,
`currency` and `paymentCurrency` `"htg"`, and `mode` from config. Item names carry no
addresses or phone numbers. `successUrl` / `cancelUrl` point to
`{APP_URL}/pay/return?attempt={id}&result=…`, which redirects to
`lakay://pay/{attemptId}?result=…`; the app's `openAuthSessionAsync` closes on that URL.

### Webhook

1. **Raw** body, `verifyWebhook(raw, "X-IconePay-Signature", secret)`; failure → 400.
2. Only `lk_` references are ours; others → 200, ignored.
3. `payment.failed` → attempt `failed`. `payment.pending`, `order.cod_placed` → ignored.
4. `payment.success` + `status: "successful"`:
   - `getTransaction(orderId)` must agree: `success`, same `referenceId`.
   - `currency === "htg"` and `Math.round(amount * 100) === amountMinor`; otherwise the
     attempt is `unapplied` and admins are told.
   - Settle by purpose (below). The `orderId` is stored as the payment's reference, and the
     existing unique reference indexes make a repeated webhook a no-op.
   - **Money that arrived is never dropped.** If the target can no longer take it, the
     payment is kept as `unapplied` for an admin to refund in Icone Pay or apply by hand.
5. 200 only after the write; any error → 500 so Icone Pay retries.

`payout.paid` / `payout.failed` are handled in phase 4.

## Phase 1 — Invoice payments (API) — built

- `payments.startInvoice({ invoiceId })` (`services/online-payments.ts`):
  - The caller is the invoice's customer and not the provider's owner.
  - The invoice is `accepted`, its request is `awaiting_payment`, it has no `reported` or
    `verified` payment, and its first pickup window starts more than 30 minutes from now.
  - A started checkout is reused for 10 minutes instead of opening a second one.
  - A gateway refusal marks the attempt `failed` and answers `payments_unavailable`.
- **Webhook** `POST /api/webhooks/icone-pay` (`payment-routes.ts`): signature, then
  `getTransaction` must agree (unknown yet → 503 so Icone Pay retries; another reference
  → 400), then settlement.
- **Settlement** is one D1 batch: a `company_payments` row with `method: "online"`,
  `provider: "Icone Pay"`, `reference: orderId`, `recordedBy: payer`, `verifiedBy: null`,
  history by `system`; payment `verified`; invoice `paid`; pickups created; attempt
  `paid`. The row is only inserted while the invoice can still take it (same conditions
  as `reviewPayment`). The manual `reviewPayment` path is unchanged.
- **Database guards** (migration `0016`): an `online` payment can only be inserted for a
  recorded attempt with the same invoice, payer, amount and order id, and only it may be
  verified without an admin and a receipt. Every other method keeps the old rule.
- **Unapplied money** stays on the attempt (`status: "unapplied"`, with a reason:
  `amount_mismatch`, `not_payable`, `duplicate_order`), never in `company_payments`. Admins
  and the payer are notified. `payments.unapplied` lists them; `payments.markRefunded`
  (another admin than the payer) closes one after the refund in Icone Pay.
- `reportPayment` refuses while a checkout from the last 30 minutes is open
  (`billing_online_pending`). `getInvoice` returns `online: { available, pending }`.
- `payments.attempt({ id })`: the payer's own checkout status, for the app to poll.
- **Development without keys:** the checkout is `/pay/dev/:attemptId` on the API, with
  Peye / Anile. Paying settles the attempt directly. Production refuses to start without
  keys.
- `GET /pay/return/:attemptId?result=` redirects to `lakay://pay/:attemptId?result=`.

New error codes for the app's strings: `billing_online_pending`, `billing_payment_exists`,
`payments_unavailable`.

## Phase 2 — Mobile: pay invoices and manage the subscription — built

- `lib/online-payment.ts` (pure, tested): reads the `lakay://pay/{attemptId}?result=` return
  link and decides what to show from the attempt's status. The app never decides
  something is paid.
- `components/online-payment.tsx`:
  - `useOnlinePayment`: starts the checkout, opens it with `openAuthSessionAsync`, then asks
    `payments.attempt` every 2 s for up to 30 s. Closing the browser counts as a cancel;
    the invoice still updates itself if MonCash confirms later.
  - `PayInvoiceOnline`: the **Peye ak MonCash** button and its outcome.
  - `UnappliedPayments`: the admin refund list (on `/admin/company-billing`).
- `app/invoices/[id].tsx`: **Peye ak MonCash** for the customer when the API says it is
  available. The manual "record an outside payment" button becomes secondary and is hidden
  while a checkout is pending.
- **Subscription:** the household request screen (`app/households/[id].tsx`) is the
  subscription. It now has an "Abònman ou" section with the next step (the one open
  invoice, from `companyBilling.forRequest().open`) and pays it in place. The invoice
  list (history), the paid-period status and **Anile** were already there.
- `app/pay/[id].tsx`: where `lakay://pay/…` lands if the app is opened by the link itself.

## Phase 3 — Online donations — built

- `payments.startContribution({ campaignId | null, amountMinor, donorName })`:
  - any signed-in user
  - 50 – 1 000 000 HTG
  - the campaign must be `approved`; `null` gives to Lakay operations (attempt target
    `lakay`)
  - The donor's name (optional, private) is kept on the attempt.
- **Settlement** inserts `fund_contributions` with `method: "online"`, `recordedBy: donor`,
  `reference: orderId`, only while the campaign is still approved; otherwise the money is
  `unapplied` for a refund.
  - Migration `0017` adds a trigger: an online contribution needs its matching attempt.
- **Notices:** `contribution_thanks` goes to the donor, and `contribution_received` to the
  team's owner and organizers. Neither carries an amount or a name.
- **Mobile:**
  - The campaign fund card (`CampaignBalance`) has **Bay ak MonCash**; signed-out
    visitors are sent to sign in first.
  - `app/give.tsx` (Sipòte Lakay, linked from the profile) gives to operations.
- The admin `recordContribution` stays for cash and bank gifts.

## Phase 4 — MonCash payouts — built

- **Destination** (`payout_destinations`, `services/payouts.ts`):
  - `payments.setDestination` takes a Haitian number (8 digits, or 509 + 8).
  - The phone the user signed in with (already proven by OTP) is confirmed at once. Any
    other number gets a 6-digit SMS code, valid for 10 minutes, with 5 tries and a resend
    at most once a minute. The code is stored hashed.
  - App: `app/payout-number.tsx`, linked from the profile and from a waiting payout.
- **Sending:** `payments.sendPayout({ kind: "company" | "fund", payoutId })`:
  - Who and what: an admin who isn't the recipient, for an `approved` company payout or a
    `draft` (reserved) fund payout, to a confirmed number.
  - It checks `getBalance().available`, records a `gateway_payouts` row, then calls
    `requestPayout` (idempotency key = that row) and `transferPayout`.
  - **Paid:** the payout becomes `sent` with `method: "online"`, `provider: "Icone Pay"`,
    and the MonCash transaction id as reference; the recipient is notified. No photo is
    needed: the MonCash id is the proof.
  - **Failed:** admins are told and can try again.
  - **Still processing:** the payout stays locked until Icone Pay answers.
  - The recipient still confirms receipt or disputes, as before.
- **Reconciliation:** the payload of `payout.paid` / `payout.failed` isn't documented, so on
  any signed payout event Lakay asks Icone Pay (`getPayout`) about every transfer still in
  flight. Admins can also tap **Mete estati a ajou** (`payments.refreshPayouts`).
- **Database guards** (migration `0018`):
  - A transfer row must match an approved payout's amount and recipient, can't be made
    by the recipient, and never changes identity.
  - An `online` send needs its paid transfer.
  - While a transfer is in flight or done, the payout can't be cancelled or marked sent by
    hand.
- App: `components/moncash-payout.tsx` on both payout screens (**Voye ak MonCash**, status,
  refresh). Manual send with a proof stays for cash and bank.

## Phase 5 — Automatic renewal — built (owner said yes, 2026-12-21)

- **Consent:** each side opts in for itself with `companyBilling.setAutoRenew`, after a
  consent checkbox. The household agrees to each new period's invoice at the plan's price
  and still pays each month itself (nothing is charged automatically). The company agrees
  to the 10% fee. Either can turn it off at any time. State lives in `auto_renewals`.
- **Daily run** (`services/renewals.ts`): the Worker cron at 12:00 UTC (Node dev: at start
  and hourly; admins: `companyBilling.runRenewals`) looks at every subscription with both
  consents. When the latest invoice is paid, ends within 7 days, and nothing is open, it
  issues the next period's invoice already agreed by both (`issued → company_accepted →
  accepted`, history by `system`). Same database rules as an admin's issue.
  - The creator is the locked `system` account (migration `0019`).
  - The household gets "Abònman ou renouvle", with a pay link; the company is told.
  - It is idempotent: the invoice id and client id are fixed per request and period.
- **Paused:** a changed plan version, an unavailable provider or customer, or no pickup
  window in the period. Both sides are told once per reason and period; the screen shows
  why.
- **App:** a "Renouvèlman otomatik chak mwa" section on the subscription screen, for both
  the household and the company.

## Tests

Each phase has API tests against a fake `Payments`. They cover:
- who may start a payment, and the deadline and duplicate rules
- the webhook: bad signature, not ours, success, a repeated webhook, wrong amount, a late
  or voided target, `getTransaction` disagreeing, failure
- the payout webhook paths

Pure mobile helpers get their own tests. Before any live key is set, there's one sandbox
run in `ICONE_PAY_MODE=test`.

## Production

- Secrets: `wrangler secret put ICONE_PAY_API_KEY` and `ICONE_PAY_SIGNING_SECRET`; variable
  `ICONE_PAY_MODE=live`. Required by `scripts/production-config.mjs`.
- In the Icone Pay dashboard for Lakay: webhook `https://{API host}/api/webhooks/icone-pay`,
  for the events `payment.success`, `payment.failed`, `payout.paid` and `payout.failed`.
  Phase 4 needs the payout API turned on.
- Pilot checklist:
  - a small real invoice paid end to end
  - a cancelled checkout
  - a refund of an `unapplied` payment
  - a donation
  - a payout to a tester's MonCash number

## What this needs from you

1. A **Lakay app in Icone Pay**: API key and signing secret, test ones first.
2. Decision 3 (fee) and phase 5 (automatic renewal, yes or no).
