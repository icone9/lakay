import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";
import {
  CLEANUP_STATUSES,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  SEVERITIES,
} from "./constants";

export * from "./constants";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => nanoid());

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date());

// ─── Auth (better-auth core tables + phone-number plugin) ──────────────────────

export const users = sqliteTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" })
      .notNull()
      .default(false),
    image: text("image"),
    phoneNumber: text("phone_number").unique(),
    phoneNumberVerified: integer("phone_number_verified", {
      mode: "boolean",
    }),
    /** Home community, picked during onboarding. Null until then. */
    communityId: text("community_id").references(() => communities.id),
    /** Always "ht": the app is Kreyòl only. Kept for a future language. */
    locale: text("locale").notNull().default("ht"),
    /** "user" | "admin" */
    role: text("role").notNull().default("user"),
    /** Suspended accounts keep their history but earn nothing and can't act. */
    banned: integer("banned", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("users_community_idx").on(t.communityId)],
);

export const sessions = sqliteTable("sessions", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const accounts = sqliteTable("accounts", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp_ms",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp_ms",
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const verifications = sqliteTable("verifications", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ─── Domain ────────────────────────────────────────────────────────────────────

export const communities = sqliteTable("communities", {
  id: id(),
  slug: text("slug").notNull().unique(),
  /** Kreyòl name where one is established, else the official name. */
  name: text("name").notNull(),
  /** Official (French) name, for search. */
  official: text("official").notNull().default(""),
  /** Department, in Kreyòl (Lwès, Nò, Latibonit…). */
  department: text("department").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  createdAt: createdAt(),
});

/**
 * Every photo the app accepts. `sha256` is unique so the same picture can never back
 * two reports or two cleanups — the cheapest anti-farming check there is.
 */
export const photos = sqliteTable(
  "photos",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    /** Object key in R2 (or the local uploads folder in dev). */
    key: text("key").notNull().unique(),
    sha256: text("sha256").notNull(),
    lat: real("lat"),
    lng: real("lng"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("photos_sha256_idx").on(t.sha256)],
);

export const reports = sqliteTable(
  "reports",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    communityId: text("community_id").references(() => communities.id),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    category: text("category", { enum: REPORT_CATEGORIES }).notNull(),
    severity: text("severity", { enum: SEVERITIES }).notNull(),
    note: text("note"),
    status: text("status", { enum: REPORT_STATUSES }).notNull().default("open"),
    /** Client-generated id so a report queued offline is never created twice. */
    clientId: text("client_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("reports_status_idx").on(t.status),
    index("reports_lat_lng_idx").on(t.lat, t.lng),
    uniqueIndex("reports_user_client_idx").on(t.userId, t.clientId),
  ],
);

export const cleanups = sqliteTable(
  "cleanups",
  {
    id: id(),
    organizerId: text("organizer_id")
      .notNull()
      .references(() => users.id),
    communityId: text("community_id").references(() => communities.id),
    /** The hotspot this cleanup is fixing, if it started from one. */
    reportId: text("report_id").references(() => reports.id),
    title: text("title").notNull(),
    description: text("description"),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: CLEANUP_STATUSES })
      .notNull()
      .default("planned"),
    beforePhotoId: text("before_photo_id").references(() => photos.id),
    afterPhotoId: text("after_photo_id").references(() => photos.id),
    bagsCollected: integer("bags_collected"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
    /** Null when verified by participant confirmations, else the admin. */
    verifiedBy: text("verified_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("cleanups_status_idx").on(t.status),
    index("cleanups_starts_at_idx").on(t.startsAt),
    index("cleanups_community_idx").on(t.communityId),
  ],
);

export const cleanupParticipants = sqliteTable(
  "cleanup_participants",
  {
    cleanupId: text("cleanup_id")
      .notNull()
      .references(() => cleanups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    /** "I was there", sent from near the site. Only confirmed people are paid. */
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    confirmLat: real("confirm_lat"),
    confirmLng: real("confirm_lng"),
  },
  (t) => [
    primaryKey({ columns: [t.cleanupId, t.userId] }),
    index("cleanup_participants_user_idx").on(t.userId),
  ],
);

/**
 * The points ledger. Balances and leaderboards are sums over this table; nothing
 * else stores a point total. The unique index makes every award idempotent: paying
 * the same (user, reason, source) twice is a constraint violation, not a bug to hunt.
 */
export const pointTransactions = sqliteTable(
  "point_transactions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    /** Snapshot of the user's community when earned, so moving doesn't rewrite history. */
    communityId: text("community_id").references(() => communities.id),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    sourceId: text("source_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("point_tx_idempotency_idx").on(t.userId, t.reason, t.sourceId),
    index("point_tx_user_created_idx").on(t.userId, t.createdAt),
    index("point_tx_community_created_idx").on(t.communityId, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Community = typeof communities.$inferSelect;
export type Photo = typeof photos.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type Cleanup = typeof cleanups.$inferSelect;
export type CleanupParticipant = typeof cleanupParticipants.$inferSelect;
export type PointTransaction = typeof pointTransactions.$inferSelect;
