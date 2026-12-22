import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";

export type CampaignBudgetItem = {
  category: "expense" | "compensation";
  label: string;
  amountMinor: number;
  recipient: string;
};
export type CampaignHistoryEntry = {
  version: number;
  action: "created" | "edited" | "submitted" | "approved" | "rejected" | "withdrawn";
  actorId: string;
  at: number;
  note: string;
  snapshot?: { title: string; description: string; completionCriteria: string; budget: CampaignBudgetItem[] };
};

export type ClaimAllocation = { userId: string; kind: "individual" | "team"; amountMinor: number };
export type ClaimHistoryEntry = {
  version: number; actorId: string; at: number;
  action: "created" | "edited" | "receipt_added" | "submitted" | "approved" | "rejected";
  note: string;
  allocations?: ClaimAllocation[];
  description?: string;
};

export type FundHistoryEntry = {
  version: number; actorId: string; at: number; action: string; note: string;
};
import {
  CLEANUP_STATUSES,
  HELP_KINDS,
  HELP_STATUSES,
  PICKUP_STATUSES,
  PLACE_UPDATE_KINDS,
  TEAM_MEMBER_ROLES,
  TEAM_MEMBER_STATUSES,
  DISPOSAL_METHODS,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  SEVERITIES,
  SITE_CHECK_RESULTS,
  SITE_CONDITIONS,
  SITE_KINDS,
  SITE_STAGES,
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

export type ProviderArea = { communityId: string; details: string };
export type ProviderHistory = {
  version: number; actorId: string; action: string; at: number; note: string;
  snapshot?: { name: string; description: string; contactPhone: string; disposalPolicy: string; serviceAreas: ProviderArea[] };
};

/** Commercial providers are separate from volunteer teams and donation campaigns. */
export const collectionProviders = sqliteTable("collection_providers", {
  id: id(), ownerId: text("owner_id").notNull().references(() => users.id),
  clientId: text("client_id").notNull(), name: text("name").notNull(),
  description: text("description").notNull(), contactPhone: text("contact_phone").notNull(),
  disposalPolicy: text("disposal_policy").notNull(),
  serviceAreas: text("service_areas", { mode: "json" }).$type<ProviderArea[]>().notNull().default([]),
  status: text("status", { enum: ["draft", "submitted", "approved", "rejected", "suspended"] }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<ProviderHistory[]>().notNull().default([]),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [uniqueIndex("collection_providers_retry_idx").on(t.ownerId, t.clientId), index("collection_providers_status_idx").on(t.status, t.id)]);

export const collectionPlans = sqliteTable("collection_plans", {
  id: id(), providerId: text("provider_id").notNull().references(() => collectionProviders.id),
  clientId: text("client_id").notNull(), name: text("name").notNull(), description: text("description").notNull(),
  priceMinor: integer("price_minor").notNull(), currency: text("currency").notNull().default("HTG"),
  billingPeriod: text("billing_period").notNull().default("monthly"),
  weekdays: text("weekdays", { mode: "json" }).$type<number[]>().notNull(),
  windowStart: text("window_start").notNull(), windowEnd: text("window_end").notNull(),
  bagsPerPickup: integer("bags_per_pickup").notNull(),
  acceptedWaste: text("accepted_waste").notNull(), excludedWaste: text("excluded_waste").notNull(),
  terms: text("terms").notNull(),
  status: text("status", { enum: ["draft", "published", "paused", "archived"] }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [uniqueIndex("collection_plans_retry_idx").on(t.providerId, t.clientId), index("collection_plans_provider_idx").on(t.providerId, t.status, t.id)]);

/** Commercial cash, prepaid obligations and earnings never reference cleanup campaigns. */
export type ServiceWindow = { date: string; startsAt: number; endsAt: number; periodEndsAt: number; grossMinor: number; companyMinor: number };
export const companyInvoices = sqliteTable("company_invoices", {
  id: id(), requestId: text("request_id").notNull().references(() => collectionRequests.id),
  providerId: text("provider_id").notNull().references(() => collectionProviders.id), customerId: text("customer_id").notNull().references(() => users.id),
  createdBy: text("created_by").notNull().references(() => users.id), clientId: text("client_id").notNull(),
  periodStart: text("period_start").notNull(), periodEnd: text("period_end").notNull(),
  grossMinor: integer("gross_minor").notNull(), feeBps: integer("fee_bps").notNull(), feeMinor: integer("fee_minor").notNull(), companyMinor: integer("company_minor").notNull(),
  windows: text("windows", { mode: "json" }).$type<ServiceWindow[]>().notNull(), paymentInstructions: text("payment_instructions").notNull(),
  status: text("status", { enum: ["issued", "company_accepted", "accepted", "paid", "void"] }).notNull().default("issued"),
  verifiedPaymentId: text("verified_payment_id"), version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(), createdAt: createdAt(),
}, t => [uniqueIndex("company_invoices_retry_idx").on(t.createdBy,t.clientId), index("company_invoices_request_idx").on(t.requestId,t.periodStart), index("company_invoices_status_idx").on(t.status,t.id)]);

export const companyPayments = sqliteTable("company_payments", {
  id: id(), invoiceId: text("invoice_id").notNull().references(() => companyInvoices.id), recordedBy: text("recorded_by").notNull().references(() => users.id), clientId: text("client_id").notNull(),
  amountMinor: integer("amount_minor").notNull(), method: text("method").notNull(), provider: text("provider").notNull(), providerKey: text("provider_key").notNull(), reference: text("reference").notNull(), referenceKey: text("reference_key").notNull(),
  receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(), verifiedBy: text("verified_by").references(() => users.id),
  status: text("status", { enum: ["reported", "verified", "rejected", "reversed"] }).notNull().default("reported"),
  version: integer("version").notNull().default(1), history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(), createdAt: createdAt(),
}, t => [uniqueIndex("company_payments_retry_idx").on(t.recordedBy,t.clientId), uniqueIndex("company_payments_reference_idx").on(t.method,t.providerKey,t.referenceKey).where(sql`${t.status} IN ('reported','verified')`),
  uniqueIndex("company_payments_verified_idx").on(t.invoiceId).where(sql`${t.status} = 'verified'`), index("company_payments_invoice_idx").on(t.invoiceId,t.id)]);

export const companyPickups = sqliteTable("company_pickups", {
  id: id(), invoiceId: text("invoice_id").notNull().references(() => companyInvoices.id), localDate: text("local_date").notNull(),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(), endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
  grossMinor: integer("gross_minor").notNull(), companyMinor: integer("company_minor").notNull(), bags: integer("bags"),
  lat: real("lat"), lng: real("lng"), completedBy: text("completed_by").references(() => users.id), confirmedBy: text("confirmed_by").references(() => users.id),
  status: text("status", { enum: ["scheduled", "completed", "confirmed", "disputed", "missed", "cancelled"] }).notNull().default("scheduled"),
  version: integer("version").notNull().default(1), history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(), createdAt: createdAt(),
}, t => [uniqueIndex("company_pickups_window_idx").on(t.invoiceId,t.localDate), index("company_pickups_invoice_idx").on(t.invoiceId,t.status)]);

export const companyPayouts = sqliteTable("company_payouts", {
  id: id(), providerId: text("provider_id").notNull().references(() => collectionProviders.id), recipientId: text("recipient_id").notNull().references(() => users.id),
  createdBy: text("created_by").notNull().references(() => users.id), approvedBy: text("approved_by").references(() => users.id), clientId: text("client_id").notNull(), amountMinor: integer("amount_minor").notNull(),
  method: text("method"), provider: text("provider"), providerKey: text("provider_key"), reference: text("reference"), referenceKey: text("reference_key"), paidAt: integer("paid_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["requested", "approved", "rejected", "cancelled", "sent", "confirmed", "disputed"] }).notNull().default("requested"),
  version: integer("version").notNull().default(1), history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(), createdAt: createdAt(),
}, t => [uniqueIndex("company_payouts_retry_idx").on(t.createdBy,t.clientId), uniqueIndex("company_payouts_reference_idx").on(t.method,t.providerKey,t.referenceKey), index("company_payouts_provider_idx").on(t.providerId,t.status,t.id)]);

/** A separate evidence index and R2 prefix for commercial payments and service proof. */
export const companyDocuments = sqliteTable("company_documents", {
  id: id(), kind: text("kind", { enum: ["payment", "payout", "pickup"] }).notNull(), targetId: text("target_id").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id), key: text("key").notNull(), sha256: text("sha256").notNull(), createdAt: createdAt(),
}, t => [index("company_documents_target_idx").on(t.kind,t.targetId),index("company_documents_hash_idx").on(t.sha256)]);

// ─── Auth (better-auth core tables + phone-number plugin) ──────────────────────

export type HouseholdAddressDetails = {
  label: string; contactName: string; contactPhone: string; communityId: string;
  street: string; landmark: string; instructions: string; lat: number; lng: number;
};
export type CollectionPlanSnapshot = {
  name: string; description: string; version: number; priceMinor: number; currency: string;
  billingPeriod: string; weekdays: number[]; windowStart: string; windowEnd: string;
  bagsPerPickup: number; acceptedWaste: string; excludedWaste: string; terms: string;
};
export type CollectionRequestHistory = { version: number; actorId: string; action: "requested" | "accepted" | "declined" | "cancelled"; note: string; at: number };

/** Exact household locations never appear in the public provider directory. */
export const householdAddresses = sqliteTable("household_addresses", {
  id: id(), userId: text("user_id").notNull().references(() => users.id), clientId: text("client_id").notNull(),
  label: text("label").notNull(), contactName: text("contact_name").notNull(), contactPhone: text("contact_phone").notNull(),
  communityId: text("community_id").notNull().references(() => communities.id),
  street: text("street").notNull(), landmark: text("landmark").notNull(), instructions: text("instructions").notNull(),
  lat: real("lat").notNull(), lng: real("lng").notNull(),
  status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
  version: integer("version").notNull().default(1), createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [uniqueIndex("household_addresses_retry_idx").on(t.userId, t.clientId), index("household_addresses_user_idx").on(t.userId, t.status)]);

/** Enrollment only: this table cannot represent paid or active service. */
export const collectionRequests = sqliteTable("collection_requests", {
  id: id(), customerId: text("customer_id").notNull().references(() => users.id),
  providerId: text("provider_id").notNull().references(() => collectionProviders.id),
  planId: text("plan_id").notNull().references(() => collectionPlans.id),
  addressId: text("address_id").notNull().references(() => householdAddresses.id),
  clientId: text("client_id").notNull(), startDate: text("start_date").notNull(),
  addressSnapshot: text("address_snapshot", { mode: "json" }).$type<HouseholdAddressDetails & { version: number }>().notNull(),
  planSnapshot: text("plan_snapshot", { mode: "json" }).$type<CollectionPlanSnapshot>().notNull(),
  providerSnapshot: text("provider_snapshot", { mode: "json" }).$type<{ name: string; version: number; disposalPolicy: string; serviceAreas: ProviderArea[] }>().notNull(),
  status: text("status", { enum: ["requested", "awaiting_payment", "declined", "cancelled"] }).notNull().default("requested"),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<CollectionRequestHistory[]>().notNull(),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [uniqueIndex("collection_requests_retry_idx").on(t.customerId, t.clientId),
  uniqueIndex("collection_requests_open_idx").on(t.addressId, t.providerId).where(sql`${t.status} IN ('requested','awaiting_payment')`),
  index("collection_requests_customer_idx").on(t.customerId, t.id), index("collection_requests_provider_idx").on(t.providerId, t.status, t.id)]);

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
    /** Canonical first report for this place. Null on the first report itself. */
    placeId: text("place_id").references((): AnySQLiteColumn => reports.id),
    /** A fresh report after a cleaned occurrence; never rewrites old evidence/points. */
    previousReportId: text("previous_report_id").references((): AnySQLiteColumn => reports.id),
    /** Client-generated id so a report queued offline is never created twice. */
    clientId: text("client_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("reports_place_idx").on(t.placeId),
    uniqueIndex("reports_previous_idx").on(t.previousReportId),
    index("reports_status_idx").on(t.status),
    index("reports_lat_lng_idx").on(t.lat, t.lng),
    uniqueIndex("reports_user_client_idx").on(t.userId, t.clientId),
  ],
);

/** Public neighborhood groups; ownership can move without changing cleanup history. */
export const teams = sqliteTable("teams", {
  id: id(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  communityId: text("community_id").notNull().references(() => communities.id),
  ownerId: text("owner_id").notNull().references(() => users.id),
  createdBy: text("created_by").notNull().references(() => users.id),
  clientId: text("client_id").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("teams_creator_client_idx").on(t.createdBy, t.clientId),
  index("teams_community_created_idx").on(t.communityId, t.createdAt, t.id),
  index("teams_owner_idx").on(t.ownerId),
]);

/** Removed rows prevent self-rejoining; voluntary leave deletes the membership. */
export const teamMembers = sqliteTable("team_members", {
  id: text("id").notNull().$defaultFn(() => nanoid()),
  teamId: text("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id),
  role: text("role", { enum: TEAM_MEMBER_ROLES }).notNull().default("member"),
  status: text("status", { enum: TEAM_MEMBER_STATUSES }).notNull().default("active"),
  version: integer("version").notNull().default(1),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [
  primaryKey({ columns: [t.teamId, t.userId] }),
  uniqueIndex("team_members_id_idx").on(t.id),
  index("team_members_user_status_idx").on(t.userId, t.status),
  index("team_members_team_status_idx").on(t.teamId, t.status, t.joinedAt, t.userId),
]);

/** Reusable templates; dates become real cleanups only when an organizer publishes. */
export const teamSchedules = sqliteTable("team_schedules", {
  id: id(),
  teamId: text("team_id").notNull().references(() => teams.id),
  createdBy: text("created_by").notNull().references(() => users.id),
  clientId: text("client_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  meetingPoint: text("meeting_point").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  frequency: text("frequency", { enum: ["weekly", "monthly"] }).notNull(),
  weekday: integer("weekday").notNull(),
  weekOfMonth: integer("week_of_month").notNull().default(1),
  time: text("time").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  status: text("status", { enum: ["active", "paused", "ended"] }).notNull().default("active"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("team_schedules_creator_client_idx").on(t.createdBy, t.clientId),
  index("team_schedules_team_status_idx").on(t.teamId, t.status, t.createdAt, t.id),
]);

export const cleanupCampaigns = sqliteTable("cleanup_campaigns", {
  id: id(),
  cleanupId: text("cleanup_id").notNull().references((): AnySQLiteColumn => cleanups.id),
  teamId: text("team_id").notNull().references(() => teams.id),
  createdBy: text("created_by").notNull().references(() => users.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  completionCriteria: text("completion_criteria").notNull(),
  currency: text("currency", { enum: ["HTG"] }).notNull().default("HTG"),
  budget: text("budget", { mode: "json" }).$type<CampaignBudgetItem[]>().notNull(),
  expenseMinor: integer("expense_minor").notNull(),
  compensationMinor: integer("compensation_minor").notNull(),
  status: text("status", { enum: ["draft", "submitted", "approved", "rejected", "withdrawn"] }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<CampaignHistoryEntry[]>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  uniqueIndex("cleanup_campaigns_cleanup_idx").on(t.cleanupId),
  index("cleanup_campaigns_team_status_idx").on(t.teamId, t.status, t.createdAt, t.id),
  index("cleanup_campaigns_status_idx").on(t.status, t.updatedAt, t.id),
]);

export const campaignClaims = sqliteTable("campaign_claims", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => cleanupCampaigns.id),
  budgetIndex: integer("budget_index").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  description: text("description").notNull(),
  allocations: text("allocations", { mode: "json" }).$type<ClaimAllocation[]>().notNull(),
  requestedMinor: integer("requested_minor").notNull(),
  approvedAllocations: text("approved_allocations", { mode: "json" }).$type<ClaimAllocation[]>().notNull().default([]),
  approvedMinor: integer("approved_minor").notNull().default(0),
  status: text("status", { enum: ["draft", "submitted", "approved", "rejected"] }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<ClaimHistoryEntry[]>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  uniqueIndex("campaign_claims_budget_idx").on(t.campaignId, t.budgetIndex),
  index("campaign_claims_status_id_idx").on(t.status, t.id),
]);

/** Bytes live in a dedicated private bucket, never the public photo bucket. */
export const claimReceipts = sqliteTable("claim_receipts", {
  id: id(),
  claimId: text("claim_id").notNull().references(() => campaignClaims.id),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id),
  key: text("key").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: createdAt(),
}, t => [uniqueIndex("claim_receipts_hash_idx").on(t.sha256), index("claim_receipts_claim_idx").on(t.claimId)]);

/** Null campaign means Lakay operating contributions, never a cleanup's money. */
export const fundContributions = sqliteTable("fund_contributions", {
  id: id(),
  campaignId: text("campaign_id").references(() => cleanupCampaigns.id),
  recordedBy: text("recorded_by").notNull().references(() => users.id),
  clientId: text("client_id").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  donorName: text("donor_name").notNull().default(""),
  method: text("method", { enum: ["cash", "bank", "mobile_money", "other", "online"] }).notNull(),
  provider: text("provider").notNull(),
  providerKey: text("provider_key").notNull(),
  reference: text("reference").notNull(),
  referenceKey: text("reference_key").notNull(),
  receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
  status: text("status", { enum: ["recorded", "reversed"] }).notNull().default("recorded"),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(),
  createdAt: createdAt(),
}, t => [
  uniqueIndex("fund_contributions_client_idx").on(t.recordedBy, t.clientId),
  uniqueIndex("fund_contributions_reference_idx").on(t.method, t.providerKey, t.referenceKey).where(sql`${t.status} = 'recorded'`),
  index("fund_contributions_campaign_idx").on(t.campaignId, t.status, t.id),
]);

export const manualPayouts = sqliteTable("manual_payouts", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => cleanupCampaigns.id),
  claimId: text("claim_id").notNull().references(() => campaignClaims.id),
  recipientId: text("recipient_id").notNull().references(() => users.id),
  recordedBy: text("recorded_by").notNull().references(() => users.id),
  clientId: text("client_id").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  status: text("status", { enum: ["draft", "sent", "confirmed", "disputed", "cancelled"] }).notNull().default("draft"),
  method: text("method", { enum: ["cash", "bank", "mobile_money", "other", "online"] }),
  provider: text("provider"),
  providerKey: text("provider_key"),
  reference: text("reference"),
  referenceKey: text("reference_key"),
  paidAt: integer("paid_at", { mode: "timestamp_ms" }),
  version: integer("version").notNull().default(1),
  history: text("history", { mode: "json" }).$type<FundHistoryEntry[]>().notNull(),
  createdAt: createdAt(),
}, t => [
  uniqueIndex("manual_payouts_client_idx").on(t.recordedBy, t.clientId),
  uniqueIndex("manual_payouts_reference_idx").on(t.method, t.providerKey, t.referenceKey),
  index("manual_payouts_campaign_idx").on(t.campaignId, t.status, t.id),
  index("manual_payouts_claim_recipient_idx").on(t.claimId, t.recipientId, t.status),
  index("manual_payouts_recipient_idx").on(t.recipientId, t.id),
]);

export const paymentProofs = sqliteTable("payment_proofs", {
  id: id(),
  payoutId: text("payout_id").notNull().references(() => manualPayouts.id),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id),
  key: text("key").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: createdAt(),
}, t => [index("payment_proofs_payout_idx").on(t.payoutId), index("payment_proofs_hash_idx").on(t.sha256)]);

export const cleanups = sqliteTable(
  "cleanups",
  {
    id: id(),
    organizerId: text("organizer_id")
      .notNull()
      .references(() => users.id),
    communityId: text("community_id").references(() => communities.id),
    /** Optional team affiliation; the named organizer still runs this event. */
    teamId: text("team_id").references(() => teams.id),
    scheduleId: text("schedule_id").references(() => teamSchedules.id),
    occurrenceDate: text("occurrence_date"),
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
    reviewedBy: text("reviewed_by").references(() => users.id),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    reviewReason: text("review_reason"),
    /** Where the bags went, declared with the AFTER photo. */
    disposal: text("disposal", { enum: DISPOSAL_METHODS }),
    disposalSiteId: text("disposal_site_id").references(() => sites.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("cleanups_schedule_date_idx").on(t.scheduleId, t.occurrenceDate),
    index("cleanups_team_starts_idx").on(t.teamId, t.startsAt),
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

/** Opt-in subscriptions to a place, retained across successive reports. */
export const placeFollows = sqliteTable("place_follows", {
  placeId: text("place_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lastSeenSeq: integer("last_seen_seq").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [
  primaryKey({ columns: [t.placeId, t.userId] }),
  index("place_follows_user_idx").on(t.userId),
]);

/** Durable, public timeline. SQL triggers record milestones with the state change. */
export const placeUpdates = sqliteTable("place_updates", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  eventKey: text("event_key").notNull().unique(),
  placeId: text("place_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
  reportId: text("report_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
  cleanupId: text("cleanup_id").references(() => cleanups.id, { onDelete: "set null" }),
  kind: text("kind", { enum: PLACE_UPDATE_KINDS }).notNull(),
  cleanupTitle: text("cleanup_title"),
  createdAt: createdAt(),
}, (t) => [index("place_updates_place_seq_idx").on(t.placeId, t.seq)]);

/** One current offer per person/category; edits request acceptance again. */
export const cleanupHelpOffers = sqliteTable("cleanup_help_offers", {
  id: id(),
  cleanupId: text("cleanup_id").notNull().references(() => cleanups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id),
  kind: text("kind", { enum: HELP_KINDS }).notNull(),
  note: text("note").notNull(),
  status: text("status", { enum: HELP_STATUSES }).notNull().default("offered"),
  /** Used to reject stale organizer decisions and edits. */
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("cleanup_help_user_kind_idx").on(t.cleanupId, t.userId, t.kind),
  index("cleanup_help_cleanup_status_idx").on(t.cleanupId, t.status),
]);

/** A publicly readable collection plan, maintained by the cleanup organizer. */
export const cleanupPickups = sqliteTable("cleanup_pickups", {
  cleanupId: text("cleanup_id").primaryKey().references(() => cleanups.id, { onDelete: "cascade" }),
  status: text("status", { enum: PICKUP_STATUSES }).notNull().default("needed"),
  collectorName: text("collector_name"),
  pickupAt: integer("pickup_at", { mode: "timestamp_ms" }),
  meetingPoint: text("meeting_point"),
  destination: text("destination"),
  note: text("note"),
  collectedAt: integer("collected_at", { mode: "timestamp_ms" }),
  updatedBy: text("updated_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  updatedAt: updatedAt(),
});

/**
 * Places trash can go: collection points, bins, dumps, recyclers, compost. Run by the
 * neighbors, not by us: someone standing there proposes it (camera photo + GPS),
 * caretakers make it real and keep checking on it. Verified when two people besides
 * the creator have checked it "ok" on site.
 */
export const sites = sqliteTable(
  "sites",
  {
    id: id(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    communityId: text("community_id").references(() => communities.id),
    kind: text("kind", { enum: SITE_KINDS }).notNull(),
    name: text("name").notNull(),
    /** When it's open or when the truck passes, in the user's words. */
    schedule: text("schedule"),
    note: text("note"),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    stage: text("stage", { enum: SITE_STAGES }).notNull().default("proposed"),
    condition: text("condition", { enum: SITE_CONDITIONS }).notNull().default("ok"),
    /** Who turned it from proposed into active (the setup photo). */
    activatedBy: text("activated_by").references(() => users.id),
    activatedAt: integer("activated_at", { mode: "timestamp_ms" }),
    verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
    lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sites_lat_lng_idx").on(t.lat, t.lng),
    index("sites_community_idx").on(t.communityId),
  ],
);

/** People looking after a site ("gadyen"). The creator is the first one. */
export const siteCaretakers = sqliteTable(
  "site_caretakers",
  {
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.userId] }),
    index("site_caretakers_user_idx").on(t.userId),
  ],
);

/** A visit: "set up", "ok", "full" or "closed". The newest one sets the condition. */
export const siteChecks = sqliteTable(
  "site_checks",
  {
    id: id(),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    result: text("result", { enum: SITE_CHECK_RESULTS }).notNull(),
    /** Required for "setup"; optional otherwise. */
    photoId: text("photo_id").references(() => photos.id),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("site_checks_site_created_idx").on(t.siteId, t.createdAt),
    index("site_checks_user_created_idx").on(t.userId, t.createdAt),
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
export type Site = typeof sites.$inferSelect;
export type SiteCheck = typeof siteChecks.$inferSelect;
export type SiteCaretaker = typeof siteCaretakers.$inferSelect;

/**
 * Phones (and later browsers) that receive push. Beeper's own device registry is what
 * push is delivered to: senders name users, never tokens. This is our record of which
 * account holds which device, so sign-out and token rotation can release it.
 */
export const pushDevices = sqliteTable("push_devices", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull(),
  platform: text("platform", { enum: ["android", "ios", "web"] }).notNull(),
  deviceName: text("device_name"),
  /** Set once Beeper accepted the token for this user; null means "try again". */
  confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("push_devices_token_idx").on(t.token),
  index("push_devices_user_idx").on(t.userId),
]);
export type PushDevice = typeof pushDevices.$inferSelect;

/**
 * How far a background sender has got through an append-only table, e.g. the last
 * `place_updates.seq` whose followers were notified. Moved with compare-and-set.
 */
export const notificationCursors = sqliteTable("notification_cursors", {
  name: text("name").primaryKey(),
  seq: integer("seq").notNull(),
});

/**
 * One checkout started through Icone Pay. Created BEFORE the customer leaves the app,
 * so the webhook trusts this row (purpose, target, payer, amount), never the payload.
 * `unapplied`: money arrived but the target could no longer take it; an admin refunds
 * it in Icone Pay and marks it `refunded`. Money that arrived is never dropped.
 */
export const paymentAttempts = sqliteTable("payment_attempts", {
  id: id(),
  purpose: text("purpose", { enum: ["invoice", "contribution"] }).notNull(),
  targetId: text("target_id").notNull(),
  payerId: text("payer_id").notNull().references(() => users.id),
  amountMinor: integer("amount_minor").notNull(),
  targetVersion: integer("target_version").notNull(),
  checkoutUrl: text("checkout_url"),
  orderId: text("order_id"),
  status: text("status", { enum: ["started", "paid", "failed", "unapplied", "refunded"] }).notNull().default("started"),
  resultId: text("result_id"),
  /** Contributions only: the name the donor chose to give ('' = anonymous). Private. */
  donorName: text("donor_name").notNull().default(""),
  note: text("note").notNull().default(""),
  resolvedBy: text("resolved_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  uniqueIndex("payment_attempts_order_idx").on(t.orderId).where(sql`${t.orderId} IS NOT NULL`),
  index("payment_attempts_target_idx").on(t.purpose, t.targetId, t.status),
  index("payment_attempts_status_idx").on(t.status, t.id),
]);

/**
 * Where a recipient's MonCash payouts go. Confirmed when it is the phone they signed in
 * with (already proven by OTP), or with an SMS code sent to the new number.
 */
export const payoutDestinations = sqliteTable("payout_destinations", {
  userId: text("user_id").primaryKey().references(() => users.id),
  /** 509 + 8 digits. */
  msisdn: text("msisdn").notNull(),
  confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
  codeHash: text("code_hash"),
  codeExpiresAt: integer("code_expires_at", { mode: "timestamp_ms" }),
  attempts: integer("attempts").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * One MonCash transfer through Icone Pay for a company payout or a campaign (fund)
 * payout. The payout is marked sent only once Icone Pay says this transfer is paid.
 */
export const gatewayPayouts = sqliteTable("gateway_payouts", {
  id: id(),
  kind: text("kind", { enum: ["company", "fund"] }).notNull(),
  payoutId: text("payout_id").notNull(),
  recipientId: text("recipient_id").notNull().references(() => users.id),
  msisdn: text("msisdn").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  /** Icone Pay's payout id, once it accepted the request. */
  gatewayId: integer("gateway_id"),
  status: text("status", { enum: ["requested", "processing", "paid", "failed"] }).notNull().default("requested"),
  moncashTransactionId: text("moncash_transaction_id"),
  failureReason: text("failure_reason").notNull().default(""),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  uniqueIndex("gateway_payouts_open_idx").on(t.kind, t.payoutId).where(sql`${t.status} != 'failed'`),
  index("gateway_payouts_status_idx").on(t.status, t.id),
]);

/**
 * Automatic monthly renewal of a household collection subscription. Both sides opt in;
 * either can turn it off. With both on, a daily job issues the next period's invoice,
 * already agreed by both, 7 days before the paid period ends. The household still pays
 * each month itself (MonCash); nothing is charged automatically.
 */
export const autoRenewals = sqliteTable("auto_renewals", {
  requestId: text("request_id").primaryKey().references(() => collectionRequests.id),
  customerAt: integer("customer_at", { mode: "timestamp_ms" }),
  providerAt: integer("provider_at", { mode: "timestamp_ms" }),
  /** Why the last run could not renew ('' = nothing wrong). */
  pausedReason: text("paused_reason").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** The id of the locked account that stands for Lakay's automatic actions (renewals). */
export const SYSTEM_USER_ID = "system";

/**
 * "How clean is your area this week?" A resident rates the area they live in, 1 (very
 * dirty) to 5 (very clean). One vote per person per week (`week` = that Monday's Haiti
 * date), so moving between areas cannot vote twice; it can be changed until the week ends.
 */
export const communityVotes = sqliteTable(
  "community_votes",
  {
    userId: text("user_id").notNull().references(() => users.id),
    week: text("week").notNull(),
    communityId: text("community_id").notNull().references(() => communities.id),
    score: integer("score").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.week] }),
    index("community_votes_community_week_idx").on(t.communityId, t.week),
  ],
);
