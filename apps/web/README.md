# Lakay public website

React Router **8.5.3 Framework Mode**, React 19.3, Vite and Tailwind 4. Kreyòl-first,
server-rendered HTML, locally hosted Bricolage Grotesque and Plus Jakarta Sans fonts.
The shared header, mobile menu, footer, error pages and design tokens form the shell
for later public directories. This milestone implements `/` and `/download`; header
links reach real landing-page sections. Account features and directories are not
implemented yet. Existing mobile/API production configuration work is independent.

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

- `LAKAY_API_URL`: optional API **origin** for the existing public `impact.summary`
  tRPC endpoint. HTTPS in production; localhost HTTP allowed only in development.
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

Emoji artwork and logo paths are reused from the mobile app. Emoji artwork is Microsoft Fluent Emoji (MIT), as documented in the root README.
The MIT notice is included in `public/emoji/LICENSE`. Self-hosted font licenses are included in `public/fonts/` and the Fontsource dependencies.

Before publishing: configure a real canonical origin; verify download availability,
anonymous API responses, keyboard navigation, mobile menu, reduced motion, slow API
failure and narrow-screen wrapping. Any future public media must respect the app's
existing visibility rules. Do not add private addresses, phone numbers or receipts
to landing content or SSR data.
