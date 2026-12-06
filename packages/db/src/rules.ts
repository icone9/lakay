/**
 * The game rules, in one place. Pure — no database, no Node — so the API enforces
 * them and the app can show them (e.g. "+50 when the cleanup is verified") from the
 * same numbers.
 *
 * Product principle: reward verified positive action, not reports. A report pays only
 * once the hotspot it flagged has actually been cleaned.
 */

export const POINTS = {
  /** Paid to the reporter when a verified cleanup fixes their hotspot. */
  reportCleaned: 5,
  /** Each participant who confirmed "I was there" on a verified cleanup. */
  cleanupAttended: 50,
  /** The organizer of a verified cleanup, on top of their own attendance. */
  cleanupOrganized: 100,
  /**
   * Whoever proposed a disposal site, and whoever set it up, once two other people have
   * checked it "ok" on site.
   */
  siteAdded: 20,
  /** Checking a site's condition on site. Once per site per day, capped per day. */
  siteChecked: 2,
} as const;

export type PointReason = keyof typeof POINTS;

export const LIMITS = {
  /** Open hotspot reports one person can file per day. Stops map spam. */
  reportsPerDay: 10,
  teamsOwned: 10,
  teamsJoined: 100,
  membersPerTeam: 500,
  schedulesPerTeam: 10,
  /** Cleanups one person can be paid attendance for per day. */
  paidCleanupsPerDay: 3,
  /** Cleanups one person can have planned/active at once as organizer. */
  openCleanupsPerOrganizer: 3,
  /** Distinct confirmed participants (besides the organizer) to auto-verify. */
  confirmationsToVerify: 2,
  /** How close (metres) to the site the organizer must be for before/after photos. */
  organizerRadiusM: 250,
  /** How close (metres) a participant must be to confirm attendance. */
  confirmRadiusM: 300,
  /** Two open reports closer than this are treated as the same hotspot. */
  duplicateReportRadiusM: 30,
  /** GPS tolerance for reporting that dumping returned to a followed place. */
  returnReportRadiusM: 100,
  /** A cleanup can be started this long before its scheduled time. */
  earlyStartMs: 2 * 60 * 60 * 1000,
  /** Confirmations are accepted until this long after the cleanup was started. */
  confirmWindowMs: 24 * 60 * 60 * 1000,
  /** Disposal sites one person can add per day. */
  sitesPerDay: 3,
  /** Two sites of the same kind closer than this are the same place. */
  duplicateSiteRadiusM: 40,
  /** How close (metres) someone must be to check a site. */
  siteCheckRadiusM: 150,
  /** Distinct people (besides the creator) who must check a site "ok" to verify it. */
  siteChecksToVerify: 2,
  /** Paid site checks per person per day. */
  paidSiteChecksPerDay: 5,
  /** How far (metres) from a cleanup we suggest disposal sites. */
  disposalSearchRadiusM: 5000,
} as const;

/** Great-circle distance in metres. */
export function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A lat/lng bounding box roughly `radiusM` around a point, for indexed prefilters. */
export function boundingBox(
  center: { lat: number; lng: number },
  radiusM: number,
) {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((center.lat * Math.PI) / 180));
  return {
    minLat: center.lat - dLat,
    maxLat: center.lat + dLat,
    minLng: center.lng - dLng,
    maxLng: center.lng + dLng,
  };
}

/** Impact levels, by lifetime points. Status, not currency. */
export const LEVELS = [
  { min: 0, key: "starter" },
  { min: 100, key: "cleaner" },
  { min: 500, key: "neighbor" },
  { min: 1500, key: "builder" },
  { min: 4000, key: "champion" },
  { min: 10000, key: "leader" },
] as const;

export type LevelKey = (typeof LEVELS)[number]["key"];

export function levelFor(points: number): {
  index: number;
  key: LevelKey;
  next: number | null;
} {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (points >= LEVELS[i]!.min) index = i;
  }
  return {
    index,
    key: LEVELS[index]!.key,
    next: LEVELS[index + 1]?.min ?? null,
  };
}

/** Start of the current day in Haiti (UTC−5 / −4 DST), as epoch ms. */
export function haitiDayStart(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Port-au-Prince",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const elapsedMs =
    ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 +
    now.getMilliseconds();
  return now.getTime() - elapsedMs;
}
