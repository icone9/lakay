# Lakay production and Android pilot runbook

This prepares an internal Android APK and the API configuration for
`https://api.lakay.app`. It does not publish to Google Play, move money, deploy a
Worker automatically, or copy local demo data to production.

## Current release targets

- Expo project: `@berlensky99/lakay`
- EAS project ID: `a45e03d4-2770-4fed-b7db-e65a90069860`
- Android application ID: `app.lakay`
- App version: `0.1.0`; EAS remotely increments Android version codes.
- Preview profile: release-mode, internally distributed **APK**, without Metro or Expo Go.
- Production profile: **AAB** for a later store submission; no store upload is configured.
- API: `https://api.lakay.app`; no web-client hostname is assumed.

An installable binary is not evidence that the API or SMS is working. Finish the
[pilot checklist](pilot-checklist.md) before inviting real users.

## 1. Provision production resources deliberately

Run Cloudflare commands from `apps/api` with the intended Cloudflare account.
First inspect existing resources; do not create duplicates. If production does not
exist, the operator can create it:

```sh
./node_modules/.bin/wrangler d1 create lakay-production
./node_modules/.bin/wrangler r2 bucket create lakay-photos-production
./node_modules/.bin/wrangler r2 bucket create lakay-receipts-production
```

Use a separate disposable backend for fictional financial rehearsals. Never mix
fictional contributions or recorded payouts into the live money ledger. A preview
APK points at the canonical API by default; use a separately configured preview
profile/API origin when rehearsing against staging.

The Cloudflare account must control the `lakay.app` zone. Custom-domain routing is
configured, but DNS/TLS must be verified after deployment. Do not bypass TLS errors.
Both R2 buckets can stay non-public: cleanup images are served by `/media/photos/`.
For the **RECEIPTS** bucket, keep r2.dev and custom public domains disabled. Never
bind it to the PHOTOS bucket or set a receipt CDN URL.

From the repository root, generate the resource-only config using the real D1 ID:

```sh
node scripts/production-config.mjs --database-id YOUR_REAL_D1_UUID
node scripts/production-config.mjs --check
```

Optional flags are `--account-id`, `--web-url`, `--photos-bucket`, and
`--receipts-bucket`. Do not configure `--web-url` until that HTTPS web client really
exists. The generated `apps/api/wrangler.production.json` is ignored by Git and
EAS; it contains resource IDs, not secrets. The generator refuses zero/placeholder
IDs, shared photo/receipt buckets, insecure routing and inline secret values.
It does not prove remote resources exist. `wrangler.jsonc` remains local-only.

## 2. Configure secrets and SMS

Run from `apps/api`, using secure CLI prompts rather than command-line secret values:

```sh
./node_modules/.bin/wrangler secret put AUTH_SECRET --config wrangler.production.json
./node_modules/.bin/wrangler secret put TWILIO_ACCOUNT_SID --config wrangler.production.json
./node_modules/.bin/wrangler secret put TWILIO_AUTH_TOKEN --config wrangler.production.json
./node_modules/.bin/wrangler secret put TWILIO_FROM --config wrangler.production.json
./node_modules/.bin/wrangler secret put BEEPER_PROJECT_ID --config wrangler.production.json
./node_modules/.bin/wrangler secret put BEEPER_SERVER_KEY --config wrangler.production.json
./node_modules/.bin/wrangler secret put ICONE_PAY_API_KEY --config wrangler.production.json
./node_modules/.bin/wrangler secret put ICONE_PAY_SIGNING_SECRET --config wrangler.production.json
```

Payments go through a **Lakay-only Icone Pay app** (never KMarkets'): its API key and its
webhook Signing Secret (`whsec_…`, Settings → Integration). Production always uses live
mode; leave `ICONE_PAY_MODE` unset or `live`. In the Icone Pay dashboard set the webhook
URL to `https://api.lakay.app/api/webhooks/icone-pay` with the events `payment.success`,
`payment.failed`, `payout.paid` and `payout.failed`, and ask Icone Pay to turn on the payout
API for Lakay's app (MonCash payouts to providers and campaign recipients). Payouts draw on
Icone Pay's `available` balance; money still in its holding period can't be sent yet.

Subscription renewals run from the Worker's daily cron (`triggers.crons`, 12:00 UTC); the
production config check refuses a config without it. Migration `0019` adds the locked
`system` account that issues renewal invoices: never unban it or give it a phone. Online money that can't be applied appears in the admin
`payments.unapplied` queue: refund it in the Icone Pay dashboard, then mark it refunded.

Generate a new random authentication secret of at least 32 characters, store it in
the operator's password manager, and use production Twilio credentials and a sender
approved for the intended destination. Verify delivery to actual Haitian numbers
and set SMS usage alerts/limits at the provider. Do not reuse development OTP logs
or assume every Haitian carrier delivers the message. Never put these secrets in
`EXPO_PUBLIC_*`, `eas.json`, app config, Git, screenshots, or the mobile archive.
Production refuses missing SMS credentials, weak placeholder authentication secrets
and insecure API/web origins. Production OTPs are never printed as a fallback.

Notifications use a **Lakay-only** Beeper project (never KMarkets'). Production also
refuses missing Beeper keys. Sign-in codes never go through Beeper. See
[the notifications plan](BEEPER_NOTIFICATIONS_PLAN.md).

## 3. Migrate and seed reference data only

Before changing an existing production database, export a backup to protected
operator storage. The example `backups/` folder is ignored by Git and EAS; protect
and move its contents to the operator's backup system. Verify access to restore
facilities and rehearse restoration into a **separate** database.

```sh
# Run inside apps/api. An initial empty database does not need a pre-migration backup.
mkdir -p backups
./node_modules/.bin/wrangler d1 export DB --remote --config wrangler.production.json --output backups/before-pilot.sql
./node_modules/.bin/wrangler d1 migrations apply DB --remote --config wrangler.production.json
```

Generate public reference data from the source constants, without reading local D1:

```sh
# Run inside packages/db; choose a new output path for each invocation.
./node_modules/.bin/tsx src/export-communities.ts /tmp/lakay-communities.sql
# Run inside apps/api.
./node_modules/.bin/wrangler d1 execute DB --remote --config wrangler.production.json --file /tmp/lakay-communities.sql
./node_modules/.bin/wrangler d1 execute DB --remote --config wrangler.production.json --command "PRAGMA foreign_key_check; SELECT COUNT(*) FROM communities;"
```

Never run the demo seed against production or import a full local database. All
migrations through `0020` are required for this release. Database migrations and
Worker deployment are separate explicit operator actions.

## 4. Validate, deploy, and smoke-test

```sh
# Repository root: local configuration check, then build-only validation.
node scripts/production-config.mjs --check
node scripts/production-deploy.mjs --dry-run
# Deployment is a separate, deliberate action after resources/secrets/backup checks.
node scripts/production-deploy.mjs
```

The deployment helper refuses the local placeholder config and always selects the
generated production file. It does not automatically migrate or restore data.

Verify `GET https://api.lakay.app/health` returns HTTP 200 and `{"ok":true}` with
valid TLS. Health checks table presence, community reference data and the private
storage binding; it does **not** send an SMS or verify R2 object permissions.
Missing configuration produces a generic HTTP 503 without secret details. Test
both actual photo upload and private receipt/proof upload with authorized accounts.
Configure monitoring to alert on health failures, Worker errors and failed SMS.

Sign up the two intended operators normally, then deliberately grant admin roles
to those exact verified accounts using the operator's protected Cloudflare console.
Do not mass-promote accounts or share OTPs. Confirm that an ordinary account cannot
open admin data and that an admin cannot review their own affiliated claims or
prepare/record a payment to themselves.

If the web client is deployed later, add its exact HTTPS origin with `WEB_APP_URL`
and redeploy; arbitrary credentialed browser origins are rejected. Android native
requests and the `lakay://` auth origin remain supported.

## 5. Build the installable Android preview

Run EAS commands from `apps/mobile`. The configured CLI version is 28.2.0 and the
build profile pins Node 24.22.1 and pnpm 11.22.0 to match this workspace.

Before the first build with notifications, set these in the EAS `preview` and
`production` environments (never in `eas.json` or Git):

- `GOOGLE_SERVICES_JSON`: a **secret file** variable holding the Firebase
  `google-services.json` for package `app.lakay`. `.easignore` keeps a local copy out of
  the upload. Without it the APK builds with the inbox but receives no push.
- `EXPO_PUBLIC_BEEPER_PROJECT_ID` and `EXPO_PUBLIC_BEEPER_PUBLISHABLE_KEY`: the Lakay
  Beeper project and its publishable key (never the server key). Without them the
  notifications screen says they are unavailable.

```sh
npx eas-cli@28.2.0 whoami
npx eas-cli@28.2.0 project:info
npx eas-cli@28.2.0 build:inspect --platform android --profile preview --stage archive --output /tmp/lakay-preview-archive
npx eas-cli@28.2.0 build --platform android --profile preview
```

The final command uploads application source to **Expo EAS**. Obtain the owner's
explicit approval for that source upload. The repository-root `.easignore` excludes
API environment files, private receipts/proofs, uploads, local D1 state, SQL dumps,
agent/operator credentials and signing files. Inspect a fresh archive before each
release, including required workspace TS sources and the lockfile. Never add a
private file just to make a cloud build pass. Keystores are managed by EAS; reuse
the same Android signing identity for future APK updates.

Once submitted, keep the build details URL and wait for **FINISHED**. A queued or
failed build is not an APK. Download the actual APK artifact and record its SHA-256,
version code, commit/working-tree state, API origin, build ID, installer and date.
Do not call an Expo JavaScript export an installable Android build.

Install the APK from the internal EAS build link on a test phone, accepting Android's
install permission for the chosen browser if appropriate. With Android platform
tools installed, the equivalent is `adb install -r /path/to/lakay-preview.apk`.
If the old app has a different signing key, do not silently uninstall it and lose
queued work: handle migration/backup and obtain the tester's agreement first.

The preview embeds the API origin and JavaScript bundle and must start without
Metro/Expo Go. Release builds refuse a missing, insecure or localhost API origin.
No public web hostname or push-token delivery is required for local cleanup reminders.

## 6. Pilot, evidence and rollback

Use the checklist as an execution record, not as a declaration that physical-phone
checks already passed. Start with one neighborhood and a small named tester group.
Financial rehearsals use disposable staging data; live ledger entries must describe
real authorized events. No automatic transfers, refunds, sent-payout reversal,
provider reconciliation or operating-expense accounting are implemented.

Archive the known-good APK and previous Worker version before deployment. If API
errors appear, stop onboarding/financial recording, inspect redacted logs, and roll
back application code only after checking schema compatibility. Do not restore an
old database over active financial records: it could erase legitimate payments.
Investigate and reconcile discrepancies before resuming. Keep backups and private
evidence outside Git and mobile build archives.

## Reference documentation

- [Expo APK builds](https://docs.expo.dev/build-reference/apk/)
- [EAS monorepos](https://docs.expo.dev/build-reference/build-with-monorepos/)
- [EAS archive exclusions](https://docs.expo.dev/build-reference/easignore/)
- [Cloudflare Worker configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)
