/**
 * Badges are derived from real stats the API already returns — nothing to store, and
 * nothing that can be earned without the underlying verified action.
 */
export type BadgeStats = {
  cleanups: number;
  organized: number;
  reports: number;
  reportsCleaned: number;
};

export const BADGES = [
  { key: "firstReport", earned: (s: BadgeStats) => s.reports >= 1 },
  { key: "firstCleanup", earned: (s: BadgeStats) => s.cleanups >= 1 },
  { key: "organizer", earned: (s: BadgeStats) => s.organized >= 1 },
  { key: "hotspotFixed", earned: (s: BadgeStats) => s.reportsCleaned >= 1 },
  { key: "regular", earned: (s: BadgeStats) => s.cleanups >= 5 },
  { key: "champion", earned: (s: BadgeStats) => s.cleanups >= 20 },
] as const;

export type BadgeKey = (typeof BADGES)[number]["key"];

export function badgesFor(stats: BadgeStats) {
  return BADGES.map((b) => ({ key: b.key as BadgeKey, earned: b.earned(stats) }));
}
