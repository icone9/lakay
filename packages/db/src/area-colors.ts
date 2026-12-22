/**
 * Colours of the area ranking on the map of Haiti, the same in the app and on the website.
 *
 * Progress and the residents' vote say how clean an area is: red to green. Points only say
 * how active its residents are, not how clean it is: one green, darker with more points.
 */
export type RankMethod = "points" | "vote" | "progress";

/** Worst to best. */
export const CLEAN_SCALE = ["#F0443A", "#FF8A1F", "#FFC94D", "#9BD86A", "#22A45D"] as const;
/** Least to most. */
export const ACTIVE_SCALE = ["#EEFBC6", "#D9F57E", "#B4E04A", "#6FB83A", "#2F8A3A"] as const;
/** Some activity, not yet enough to rank. */
export const WAITING_COLOR = "#D9D5CC";

const step = (share: number) => Math.max(0, Math.min(4, Math.floor(share * 5)));

/**
 * The colour of a ranked area's value. `top` is the best value of the list: points are
 * shared out by their square root, or one busy area would leave all the others pale.
 */
export function rankColor(method: RankMethod, value: number, top: number): string {
  if (method === "progress") return CLEAN_SCALE[step(value / 100)]!;
  if (method === "vote") return CLEAN_SCALE[step((value - 1) / 4)]!;
  return ACTIVE_SCALE[top > 0 ? step(Math.sqrt(Math.max(0, value) / top)) : 0]!;
}

/** The key under the map: five colours, and what the two ends mean. */
export function rankLegend(method: RankMethod): { colors: readonly string[]; low: string; high: string } {
  if (method === "progress") return { colors: CLEAN_SCALE, low: "0", high: "100" };
  if (method === "vote") return { colors: CLEAN_SCALE, low: "1 ★", high: "5 ★" };
  return { colors: ACTIVE_SCALE, low: "Mwens pwen", high: "Plis pwen" };
}

/** Colour of every area of a ranking, by community id. */
export function rankColors(
  method: RankMethod,
  items: readonly { communityId: string; value: number }[],
  waiting: readonly string[] = [],
): Map<string, string> {
  const top = Math.max(0, ...items.map((i) => i.value));
  const colors = new Map<string, string>(waiting.map((id) => [id, WAITING_COLOR]));
  for (const i of items) colors.set(i.communityId, rankColor(method, i.value, top));
  return colors;
}
