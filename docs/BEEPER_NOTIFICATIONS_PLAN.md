# Notifications through Beeper — plan

**Status:** All three phases are built: every event below, and the Android app (push,
inbox, bell). Not yet verified on a real phone: that needs the Firebase file and the Lakay
Beeper keys. iOS push needs Firebase Messaging (`@react-native-firebase/messaging`), since
Beeper refuses raw APNs tokens.
**Date:** 2026-12-21.
**Model:** KMarkets (`~/code/kmarkets`, see its `docs/BEEPER_MIGRATION_PLAN.md`). Copy its
patterns, not its business events.

## Where Lakay is today

- **No server push.** The API cannot reach a phone. Everything a user learns, they learn
  by opening the app.
- **Local reminders only.** `apps/mobile/lib/reminders.ts` + `reminder-plan.ts` schedule
  "tomorrow" and "in one hour" reminders for cleanups a user opted into, with
  `expo-notifications` on the device (channel `cleanup-reminders`). These work offline
  and should stay.
- **An in-app feed already exists** for followed places: `place_updates` rows
  (`PLACE_UPDATE_KINDS` in `packages/db/src/constants.ts`) with unread counts in
  `apps/api/src/routers/following.ts`. Nobody is told when a row appears.
- **SMS** (`apps/api/src/lib/sms.ts`, Twilio) is for sign-in codes only and stays that way.

The cost of that gap is highest at **verification**: a cleanup is verified only after 2
participants confirm "I was there" (`apps/api/src/services/verify.ts`). If they are not
told the organizer submitted, the cleanup sits in `submitted` and nobody gets points.

## Decisions to confirm

1. **A separate Beeper project for Lakay** (recommended). Sharing KMarkets' project would
   mix subscribers, user IDs and dashboards of two unrelated apps.
2. **Before or after the first pilot APK.** Push needs Firebase built into the binary, so
   adding it after the pilot means a second APK for every tester. Recommended: before.
3. **A Firebase project for `app.lakay`** (Android `google-services.json`). Beeper sends
   through FCM and refuses raw APNs tokens, so iOS later also uses FCM.

## Phase 1 — API

| File | Change |
| --- | --- |
| `apps/api/package.json` | Add `beeper-sdk` (KMarkets runs 0.4.0). |
| `apps/api/src/lib/beeper.ts` | Port KMarkets' `getBeeper()`: lazy, memoized, ignores a dashboard `BEEPER_BASE_URL`. |
| `apps/api/src/lib/config.ts` | `BEEPER_PROJECT_ID`, `BEEPER_SERVER_KEY`, optional `BEEPER_BASE_URL`. **Required in production** (add to the production checks and `config.test.ts`); optional in development. |
| `apps/api/src/lib/notify.ts` (new) | One `notify(ctx, {...})` helper: no keys in development → log to the console like SMS does; otherwise `triggerNotification` with an `idempotencyKey`, inside try/catch and `executionCtx.waitUntil`, so a notification failure never fails or slows the action. |
| `packages/db` schema + migration `0014` | `push_devices` (user, token unique, platform, provider, confirmed_at), like KMarkets `push-device.ts`. |
| `apps/api/src/routers/notifications.ts` (new) | `widgetSession` (subscriber = session user, never input), `registerDevice`, `unregisterDevice`, `releaseDevice` (by token, no session). |
| `wrangler` / runbook | `wrangler secret put BEEPER_SERVER_KEY`; vars for the project ID. Add to `scripts/production-config.mjs` checks and `docs/production-runbook.md`. |

## Phase 2 — Events (first set)

All texts in Kreyòl, `channels: ["in_app", "push"]`, `actionUrl` to the screen.

| Event | Hook | Who | Idempotency key |
| --- | --- | --- | --- |
| Cleanup submitted, needs confirmation | `cleanups.ts` submit (~l.407) | Joined participants who have not confirmed | `cleanup-confirm:{cleanupId}` |
| Cleanup verified, points paid | `verifyCleanup` when it returns `true` | Attendees, organizer, hotspot reporter | `cleanup-verified:{cleanupId}` |
| Cleanup rejected | `cleanups.ts` reject (~l.497) | Organizer | `cleanup-rejected:{cleanupId}` |
| Update at a followed place | where `place_updates` rows are inserted | Followers except the actor | `place-update:{placeId}:{seq}` |
| Waiting for admin review | cleanup / provider / campaign submitted | Admins | `admin-review:{kind}:{id}:{version}` |
| Coordination offer accepted or declined | `coordination.ts` | Offer author | `offer:{id}:{version}` |
| Invoice issued, payment recorded, payout made | `company-billing.ts`, `funds.ts` | Customer / provider owner / recipient | `{kind}:{id}:{version}` |

Built as `services/cleanup-notices.ts` (first three rows) and `services/notices.ts` (the
rest). Admin requests also cover claims and payout requests; decisions go back to the
provider owner, campaign and claim organizers, and payout recipients. Followed places
are sent after every mutation from the `place_updates` rows the SQL triggers write,
tracked by `notification_cursors` (migration `0015`). Starting a cleanup and pickup edits
are not pushed to followers. No notice includes amounts, references or private notes.

## Phase 3 — Mobile

- **Firebase:** add `google-services.json` and the config in `app.config.ts` (keep it out of
  Git if the project prefers; EAS file secret).
- **`lib/push.tsx`:** port from KMarkets: get the FCM token (`getDevicePushTokenAsync`),
  register via `notifications.registerDevice`, remember it only once Beeper confirmed,
  release it on sign-out (retry at next start when offline).
- **Inbox:** `beeper-inbox-native` provider + a `/notifications` screen with an unread
  badge on Home/Profile; config `EXPO_PUBLIC_BEEPER_PROJECT_ID` /
  `EXPO_PUBLIC_BEEPER_PUBLISHABLE_KEY` in `eas.json` and `.env.example`.
- **Taps:** route only to known in-app paths (same rule as `cleanupReturnPath`), never to an
  external URL.
- **Android channels:** keep `cleanup-reminders`; add e.g. `cleanups` and `money`.
- **Permission:** ask in context (after joining a cleanup), as the reminders already do.

## Phase 4 — Tests and pilot

- API tests with `getBeeper` mocked: each event above triggers once, with the right
  recipients, and never for the actor; a Beeper failure does not fail the mutation.
- Production config refuses missing Beeper keys.
- Pilot checklist: push received with the app closed, tap opens the right screen,
  sign-out stops push, inbox shows history, permission denied still leaves the inbox.

## Out of scope

Sign-in codes (stay on Twilio), email, WhatsApp, marketing broadcasts.
