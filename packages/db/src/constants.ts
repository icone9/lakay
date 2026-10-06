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
