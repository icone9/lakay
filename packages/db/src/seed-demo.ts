/**
 * Demo content for previewing the app locally: people, hotspots, cleanups in every
 * state, disposal sites, and points. Every row id starts with "demo-" and is replaced on each run.
 * Never run against production.
 *
 * Sign in as the demo user with +509 3700 0001 (the code prints in the API terminal).
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { localDb } from "./local";
import { haitiDate } from "./recurrence";
import { like, or } from "drizzle-orm";
import type { SQLiteTable, SQLiteInsertValue } from "drizzle-orm/sqlite-core";
import {
  cleanupParticipants,
  cleanups,
  communityVotes,
  photos,
  pointTransactions,
  reports,
  sessions,
  siteCaretakers,
  siteChecks,
  sites,
  users,
} from "./index";

const { db, dispose } = await localDb();

// One row per statement keeps seed queries under D1's bound-parameter limit.
async function insertRows<T extends SQLiteTable>(table: T, rows: SQLiteInsertValue<T>[]) {
  for (const row of rows) await db.insert(table).values(row);
}

try {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const now = Date.now();
  const D = { lat: 18.5446, lng: -72.3029 }; // Delmas
  const near = (dLat: number, dLng: number) => ({ lat: D.lat + dLat, lng: D.lng + dLng });

  // ─── Clean previous run ────────────────────────────────────────────────────────
  await db.delete(pointTransactions).where(or(like(pointTransactions.id, "demo-%"), like(pointTransactions.userId, "demo-%")));
  await db.delete(cleanupParticipants).where(like(cleanupParticipants.cleanupId, "demo-%"));
  await db.delete(cleanups).where(like(cleanups.id, "demo-%"));
  await db.delete(siteChecks).where(like(siteChecks.siteId, "demo-%"));
  await db.delete(siteCaretakers).where(like(siteCaretakers.siteId, "demo-%"));
  await db.delete(sites).where(like(sites.id, "demo-%"));
  await db.delete(reports).where(like(reports.id, "demo-%"));
  await db.delete(photos).where(like(photos.id, "demo-%"));
  await db.delete(communityVotes).where(like(communityVotes.userId, "demo-%"));
  await db.delete(sessions).where(like(sessions.userId, "demo-%"));
  await db.delete(users).where(like(users.id, "demo-%"));

  // ─── Photos ────────────────────────────────────────────────────────────────────
  const uploads = resolve("../../apps/api/uploads/photos/demo");
  mkdirSync(uploads, { recursive: true });
  const photoRows = [];
  for (let i = 1; i <= 6; i++) {
    for (const kind of ["before", "after"] as const) {
      copyFileSync(resolve(`demo/${kind}-${i}.jpg`), resolve(uploads, `${kind}-${i}.jpg`));
      photoRows.push({ id: `demo-${kind}-${i}`, userId: "demo-jean", key: `photos/demo/${kind}-${i}.jpg`, sha256: `demo-${kind}-${i}` });
    }
  }
  // Sites reuse the clean "after" shots: a tidy corner is what a working site looks like.
  for (let i = 1; i <= 5; i++) {
    copyFileSync(resolve(`demo/after-${i + 1}.jpg`), resolve(uploads, `site-${i}.jpg`));
    photoRows.push({ id: `demo-site-${i}`, userId: "demo-jean", key: `photos/demo/site-${i}.jpg`, sha256: `demo-site-${i}` });
  }

  // ─── People ────────────────────────────────────────────────────────────────────
  const people = [
    { id: "demo-me", name: "Nancy Pierre", community: "delmas", phone: "+50937000001" },
    { id: "demo-jean", name: "Jean Baptiste", community: "delmas" },
    { id: "demo-marie", name: "Marie Joseph", community: "delmas" },
    { id: "demo-wood", name: "Wood Etienne", community: "delmas" },
    { id: "demo-rose", name: "Rose Charles", community: "carrefour" },
    { id: "demo-kervens", name: "Kervens Louis", community: "carrefour" },
    { id: "demo-sandra", name: "Sandra Michel", community: "petion-ville" },
    { id: "demo-ricardo", name: "Ricardo Jean-Louis", community: "port-au-prince" },
    { id: "demo-judith", name: "Judith Alexis", community: "cap-haitien" },
    { id: "demo-fritz", name: "Fritz Desir", community: "jacmel" },
  ];
  await insertRows(users,
    people.map((p) => ({
      id: p.id,
      name: p.name,
      email: `${p.id}@demo.lakay.app`,
      phoneNumber: p.phone ?? null,
      phoneNumberVerified: Boolean(p.phone),
      communityId: p.community,
    })),
  );
  await insertRows(photos, photoRows.map((p) => ({ ...p, userId: p.id.includes("before-1") || p.id.includes("after-1") ? "demo-me" : "demo-jean" })));

  // ─── Hotspots ──────────────────────────────────────────────────────────────────
  await insertRows(reports, [
    { id: "demo-r1", userId: "demo-marie", communityId: "delmas", photoId: "demo-before-3", ...near(0.002, 0.001), category: "plastic", severity: "large", note: "Devan mache a, kanal la bouche.", clientId: "demo-r1", createdAt: new Date(now - 2 * DAY) },
    { id: "demo-r2", userId: "demo-wood", communityId: "delmas", photoId: "demo-before-4", ...near(-0.003, 0.004), category: "general", severity: "medium", clientId: "demo-r2", createdAt: new Date(now - 5 * HOUR) },
    { id: "demo-r3", userId: "demo-me", communityId: "delmas", photoId: "demo-before-5", ...near(0.006, -0.003), category: "organic", severity: "small", clientId: "demo-r3", createdAt: new Date(now - DAY) },
    { id: "demo-r4", userId: "demo-me", communityId: "delmas", photoId: "demo-before-1", ...near(-0.001, -0.002), category: "general", severity: "large", status: "cleaned", clientId: "demo-r4", createdAt: new Date(now - 9 * DAY) },
    { id: "demo-r5", userId: "demo-jean", communityId: "delmas", photoId: "demo-before-6", ...near(0.0015, 0.0025), category: "plastic", severity: "large", status: "planned", clientId: "demo-r5", createdAt: new Date(now - 3 * DAY) },
  ]);

  // ─── Disposal sites ────────────────────────────────────────────────────────────
  await insertRows(sites, [
    // Verified and running: where demo-c1's bags went.
    {
      id: "demo-s1", createdBy: "demo-jean", communityId: "delmas", kind: "collection", name: "Pwen kamyon Delmas 33",
      schedule: "Lendi, mèkredi, vandredi · 6è–9è maten", note: "Mete sak yo bò mi a, pa nan kanal la.",
      photoId: "demo-site-1", ...near(-0.0015, -0.0012), stage: "active", condition: "ok",
      activatedBy: "demo-jean", activatedAt: new Date(now - 30 * DAY), verifiedAt: new Date(now - 28 * DAY),
      lastCheckedAt: new Date(now - 6 * HOUR), createdAt: new Date(now - 30 * DAY),
    },
    // Running but full today — the reason caretakers check.
    {
      id: "demo-s2", createdBy: "demo-marie", communityId: "delmas", kind: "bin", name: "Poubèl mache Delmas 32",
      photoId: "demo-site-2", ...near(0.0022, 0.0012), stage: "active", condition: "full",
      activatedBy: "demo-marie", activatedAt: new Date(now - 12 * DAY),
      lastCheckedAt: new Date(now - 3 * HOUR), createdAt: new Date(now - 12 * DAY),
    },
    {
      id: "demo-s3", createdBy: "demo-wood", communityId: "delmas", kind: "recycling", name: "Resiklaj Ti Wood",
      schedule: "Chak jou · 8è–4è", note: "Pran boutèy plastik ak kanèt. Lave yo anvan.",
      photoId: "demo-site-3", ...near(-0.0035, 0.003), stage: "active", condition: "ok",
      activatedBy: "demo-wood", activatedAt: new Date(now - 20 * DAY), verifiedAt: new Date(now - 18 * DAY),
      lastCheckedAt: new Date(now - 2 * DAY), createdAt: new Date(now - 20 * DAY),
    },
    // Ideas the neighborhood is rallying around.
    {
      id: "demo-s4", createdBy: "demo-me", communityId: "delmas", kind: "bin", name: "Kwen Ri Kanapevè",
      note: "Kote sa a toujou sal. Yon gwo poubèl ta rezoud pwoblèm nan.",
      photoId: "demo-site-4", ...near(0.0045, -0.0018), stage: "proposed", lastCheckedAt: new Date(now - 4 * DAY), createdAt: new Date(now - 4 * DAY),
    },
    {
      id: "demo-s5", createdBy: "demo-rose", communityId: "delmas", kind: "compost", name: "Jaden konpòs lekòl la",
      note: "Lekòl la dakò. Nou bezwen 3 moun pou bati bwat la.",
      photoId: "demo-site-5", ...near(0.005, 0.0035), stage: "proposed", lastCheckedAt: new Date(now - DAY), createdAt: new Date(now - DAY),
    },
  ]);
  const care = (siteId: string, ids: string[]) => ids.map((userId) => ({ siteId, userId }));
  await insertRows(siteCaretakers, [
    ...care("demo-s1", ["demo-jean", "demo-me", "demo-marie", "demo-wood"]),
    ...care("demo-s2", ["demo-marie", "demo-wood"]),
    ...care("demo-s3", ["demo-wood"]),
    ...care("demo-s4", ["demo-me", "demo-jean", "demo-sandra"]),
    ...care("demo-s5", ["demo-rose"]),
  ]);
  await insertRows(siteChecks, [
    { id: "demo-k1", siteId: "demo-s1", userId: "demo-jean", result: "setup", photoId: null, ...near(-0.0015, -0.0012), createdAt: new Date(now - 30 * DAY) },
    { id: "demo-k2", siteId: "demo-s1", userId: "demo-marie", result: "ok", ...near(-0.0015, -0.0012), createdAt: new Date(now - 29 * DAY) },
    { id: "demo-k3", siteId: "demo-s1", userId: "demo-me", result: "ok", ...near(-0.0015, -0.0012), createdAt: new Date(now - 28 * DAY) },
    { id: "demo-k4", siteId: "demo-s1", userId: "demo-wood", result: "full", ...near(-0.0015, -0.0012), createdAt: new Date(now - 3 * DAY) },
    { id: "demo-k5", siteId: "demo-s1", userId: "demo-jean", result: "ok", ...near(-0.0015, -0.0012), createdAt: new Date(now - 6 * HOUR) },
    { id: "demo-k6", siteId: "demo-s2", userId: "demo-wood", result: "full", ...near(0.0022, 0.0012), createdAt: new Date(now - 3 * HOUR) },
  ]);

  // ─── Cleanups ──────────────────────────────────────────────────────────────────
  await insertRows(cleanups, [
    // Verified, with the demo user in it — the celebration screen.
    {
      id: "demo-c1", organizerId: "demo-jean", communityId: "delmas", reportId: "demo-r4",
      title: "Netwaye Delmas 33", description: "Netwaye zòn nan alantou mache Delmas 33. Pote gan ak sak si w genyen.",
      ...near(-0.001, -0.002), startsAt: new Date(now - 8 * DAY), status: "verified",
      beforePhotoId: "demo-before-1", afterPhotoId: "demo-after-1", bagsCollected: 83, disposal: "site", disposalSiteId: "demo-s1",
      startedAt: new Date(now - 8 * DAY), submittedAt: new Date(now - 8 * DAY + 3 * HOUR), verifiedAt: new Date(now - 8 * DAY + 4 * HOUR),
    },
    {
      id: "demo-c2", organizerId: "demo-rose", communityId: "carrefour",
      title: "Plaj Kafou pwòp", ...near(-0.004, -0.09), startsAt: new Date(now - 3 * DAY), status: "verified",
      beforePhotoId: "demo-before-2", afterPhotoId: "demo-after-2", bagsCollected: 41, disposal: "truck",
      startedAt: new Date(now - 3 * DAY), submittedAt: new Date(now - 3 * DAY + 2 * HOUR), verifiedAt: new Date(now - 3 * DAY + 5 * HOUR),
    },
    // Upcoming, organised by someone else — join / event page.
    {
      id: "demo-c3", organizerId: "demo-jean", communityId: "delmas", reportId: "demo-r5",
      title: "Kanal Ri Pave", description: "Objektif: 100 sak. N ap kòmanse bò lekòl la.",
      ...near(0.0015, 0.0025), startsAt: new Date(now + DAY + 2 * HOUR), status: "planned",
    },
    // Organised by the demo user, tomorrow — the organizer's "take the BEFORE photo".
    {
      id: "demo-c4", organizerId: "demo-me", communityId: "delmas",
      title: "Lekòl Nasyonal Delmas", ...near(0.004, -0.001), startsAt: new Date(now + 2 * DAY), status: "planned",
    },
    // Active right now, demo user joined but not confirmed — "I was there".
    {
      id: "demo-c5", organizerId: "demo-marie", communityId: "delmas",
      title: "Ri Kafou Fèy", ...near(0.0005, 0.0005), startsAt: new Date(now - HOUR), status: "active",
      beforePhotoId: "demo-before-6", startedAt: new Date(now - HOUR),
    },
  ]);

  const join = (cleanupId: string, ids: string[], confirmed: boolean) =>
    ids.map((userId) => ({ cleanupId, userId, confirmedAt: confirmed ? new Date(now - 7 * DAY) : null }));
  await insertRows(cleanupParticipants, [
    ...join("demo-c1", ["demo-jean"], false),
    ...join("demo-c1", ["demo-me", "demo-marie", "demo-wood"], true),
    ...join("demo-c2", ["demo-rose"], false),
    ...join("demo-c2", ["demo-kervens"], true),
    ...join("demo-c3", ["demo-jean", "demo-marie", "demo-wood", "demo-rose", "demo-sandra", "demo-kervens", "demo-ricardo"], false),
    ...join("demo-c4", ["demo-me", "demo-wood"], false),
    ...join("demo-c5", ["demo-marie", "demo-me", "demo-jean"], false),
  ]);

  // ─── Points (what verification would have paid, plus history for the board) ──
  const tx: { userId: string; community: string; reason: string; amount: number; daysAgo: number; source?: string }[] = [
    { userId: "demo-me", community: "delmas", reason: "cleanupAttended", amount: 50, daysAgo: 8, source: "demo-c1" },
    { userId: "demo-me", community: "delmas", reason: "reportCleaned", amount: 5, daysAgo: 8, source: "demo-r4" },
    { userId: "demo-jean", community: "delmas", reason: "cleanupAttended", amount: 50, daysAgo: 8, source: "demo-c1" },
    { userId: "demo-jean", community: "delmas", reason: "cleanupOrganized", amount: 100, daysAgo: 8, source: "demo-c1" },
    { userId: "demo-marie", community: "delmas", reason: "cleanupAttended", amount: 50, daysAgo: 8, source: "demo-c1" },
    { userId: "demo-wood", community: "delmas", reason: "cleanupAttended", amount: 50, daysAgo: 8, source: "demo-c1" },
    { userId: "demo-rose", community: "carrefour", reason: "cleanupAttended", amount: 50, daysAgo: 3, source: "demo-c2" },
    { userId: "demo-rose", community: "carrefour", reason: "cleanupOrganized", amount: 100, daysAgo: 3, source: "demo-c2" },
    { userId: "demo-kervens", community: "carrefour", reason: "cleanupAttended", amount: 50, daysAgo: 3, source: "demo-c2" },
  ];
  // Older history so levels and the leaderboard have some depth.
  const history: [string, string, number][] = [
    ["demo-me", "delmas", 6], ["demo-jean", "delmas", 9], ["demo-marie", "delmas", 4], ["demo-wood", "delmas", 2],
    ["demo-rose", "carrefour", 8], ["demo-kervens", "carrefour", 5], ["demo-sandra", "petion-ville", 7],
    ["demo-ricardo", "port-au-prince", 6], ["demo-judith", "cap-haitien", 4], ["demo-fritz", "jacmel", 3],
  ];
  for (const [userId, community, n] of history) {
    for (let i = 0; i < n; i++) tx.push({ userId, community, reason: "cleanupAttended", amount: 50, daysAgo: 10 + i * 3 });
  }
  await insertRows(pointTransactions,
    tx.map((p, i) => ({
      id: `demo-tx-${i}`,
      userId: p.userId,
      communityId: p.community,
      amount: p.amount,
      reason: p.reason,
      sourceId: p.source ?? `demo-src-${i}`,
      createdAt: new Date(now - p.daysAgo * DAY),
    })),
  );

  // ─── Cleanliness votes ─────────────────────────────────────────────────────────
  // Delmas has 3 voters this week (ranked); Kafou only 2 (not enough). The demo user
  // has not voted, so the vote can be tried from Delmas' page.
  const monday = (daysAgo: number) => {
    const ms = Date.parse(`${haitiDate(now - daysAgo * DAY)}T12:00:00Z`);
    return new Date(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
  };
  await insertRows(communityVotes, [
    { userId: "demo-jean", week: monday(0), communityId: "delmas", score: 4 },
    { userId: "demo-marie", week: monday(0), communityId: "delmas", score: 3 },
    { userId: "demo-wood", week: monday(0), communityId: "delmas", score: 4 },
    { userId: "demo-jean", week: monday(7), communityId: "delmas", score: 3 },
    { userId: "demo-rose", week: monday(0), communityId: "carrefour", score: 2 },
    { userId: "demo-kervens", week: monday(0), communityId: "carrefour", score: 3 },
  ]);

  console.log(`Demo data ready in local D1. Sign in with +509 3700 0001.`);

} finally {
  await dispose();
}
