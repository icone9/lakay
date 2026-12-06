/** Enums shared by the schema, the API and the app. Pure: safe to bundle on the phone. */

export const REPORT_CATEGORIES = [
  "general",
  "plastic",
  "cardboard",
  "glass",
  "metal",
  "organic",
  "other",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const SEVERITIES = ["small", "medium", "large"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** open → planned (a cleanup claimed it) → cleaned (that cleanup was verified). */
export const REPORT_STATUSES = ["open", "planned", "cleaned", "rejected"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * planned → active (organizer posted the BEFORE photo on site)
 *         → submitted (AFTER photo posted, waiting for participant confirmations)
 *         → verified (enough confirmations, or an admin) — points are paid here
 * Any non-final state can become cancelled; an admin can reject a submitted one.
 */
export const CLEANUP_STATUSES = [
  "planned",
  "active",
  "submitted",
  "verified",
  "rejected",
  "cancelled",
] as const;
export type CleanupStatus = (typeof CLEANUP_STATUSES)[number];

/**
 * Where trash can go once it's collected. Cleanups only last if the bags have somewhere
 * to go, so every kind here is a real, permanent place someone can walk to.
 */
export const SITE_KINDS = [
  /** A corner where the town hall / SMCRS truck picks up. */
  "collection",
  /** A public bin or skip. */
  "bin",
  /** An official dumping ground. */
  "dump",
  /** Someone who buys or takes plastic, metal or glass. */
  "recycling",
  /** A place that takes food and garden waste. */
  "compost",
] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

/**
 * proposed → a spot neighbors think could work (an empty corner for a bin, a place the
 *            truck could stop). People join as caretakers to make it happen.
 * active   → it's really there and in use (set up with an on-site photo, or added as
 *            already existing).
 * removed  → gone, or never real. Hidden.
 */
export const SITE_STAGES = ["proposed", "active", "removed"] as const;
export type SiteStage = (typeof SITE_STAGES)[number];

/** How an active site is doing, from the latest check by someone standing there. */
export const SITE_CONDITIONS = ["ok", "full", "closed"] as const;
export type SiteCondition = (typeof SITE_CONDITIONS)[number];

/** A visit's outcome. "setup" turns a proposed site into an active one. */
export const SITE_CHECK_RESULTS = ["setup", "ok", "full", "closed"] as const;
export type SiteCheckResult = (typeof SITE_CHECK_RESULTS)[number];

/** Where a cleanup's bags went. "waiting" is allowed, but it's the gap we want to see. */
export const DISPOSAL_METHODS = ["site", "truck", "waiting"] as const;
export type DisposalMethod = (typeof DISPOSAL_METHODS)[number];

/** Ways to help without requiring attendance or a payment. */
export const HELP_KINDS = ["time", "bags", "gloves", "tools", "transport"] as const;
export type HelpKind = (typeof HELP_KINDS)[number];
export const HELP_STATUSES = ["offered", "accepted", "declined", "withdrawn"] as const;
export const PICKUP_STATUSES = ["needed", "scheduled", "collected"] as const;

/** Public milestones; private contribution notes never enter this stream. */
export const PLACE_UPDATE_KINDS = [
  "reported", "dumping_returned", "cleanup_planned", "cleanup_started",
  "cleanup_verified", "cleanup_cancelled", "cleanup_rejected",
  "pickup_scheduled", "pickup_updated", "pickup_needed", "pickup_collected",
] as const;
export type PlaceUpdateKind = (typeof PLACE_UPDATE_KINDS)[number];

export const TEAM_MEMBER_ROLES = ["member", "organizer"] as const;
export type TeamMemberRole = (typeof TEAM_MEMBER_ROLES)[number];
export const TEAM_MEMBER_STATUSES = ["active", "removed"] as const;
