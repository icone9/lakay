import { cleanups, communities, communityVotes, pointTransactions, reports, sites, users, type Db } from "@lakay/db";
import { haitiDate } from "@lakay/db/recurrence";
import { and, avg, count, countDistinct, desc, eq, gte, inArray, ne, sql, sum } from "drizzle-orm";

/**
 * Three ways to rank areas, because none of them alone says "how clean":
 *  - points:   how much residents did (reports, cleanups, site checks), from the points ledger.
 *  - vote:     how clean residents say their own area is, 1 (very dirty) to 5 (very clean).
 *  - progress: a 0–100 score from what the app can see (formula below, also shown publicly).
 * An area with too little data is left out of vote and progress instead of being guessed.
 */
export const METHODS = ["points", "vote", "progress"] as const;
export const PERIODS = ["week", "month", "all"] as const;
export type Method = (typeof METHODS)[number];
export type Period = (typeof PERIODS)[number];

/** Fewer different voters than this and an area's average is not shown or ranked. */
export const MIN_VOTERS = 3;
/** Reports + verified cleanups in the period needed before a progress score means anything. */
export const MIN_ACTIVITY = 3;
/** Verified cleanups that earn the full cleanup share of the progress score. */
const CLEANUP_TARGET: Record<Period, number> = { week: 1, month: 3, all: 10 };
/** Open reports (small 1, medium 2, large 3) at which the "open trash" share reaches zero. */
const OPEN_LIMIT = 15;
/** Share of the progress score for each signal; a missing signal is left out, not zero. */
export const WEIGHTS = { cleanedRate: 40, cleanups: 25, openTrash: 20, sitesWorking: 15 } as const;

const DAY = 86_400_000;

function since(period: Period, now: number): Date | null {
  if (period === "week") return new Date(now - 7 * DAY);
  if (period === "month") return new Date(now - 30 * DAY);
  return null;
}

/** The Monday (Haiti date) of the week `date` falls in: votes are kept per week. */
export function weekOf(date: string): string {
  const ms = Date.parse(`${date}T12:00:00Z`);
  const back = (new Date(ms).getUTCDay() + 6) % 7;
  return new Date(ms - back * DAY).toISOString().slice(0, 10);
}

function firstWeek(period: Period, now: number): string | null {
  if (period === "week") return weekOf(haitiDate(now));
  if (period === "month") return weekOf(haitiDate(now - 28 * DAY));
  return null;
}

export type Standing = {
  communityId: string; name: string; department: string;
  /** points, average vote (one decimal) or progress score. */
  value: number;
  /** contributors (points), voters (vote) or reports + verified cleanups (progress). */
  count: number;
};

export type Progress = {
  score: number | null;
  reported: number; cleaned: number; verifiedCleanups: number;
  openWeight: number; openReports: number; activeSites: number; workingSites: number;
};

async function points(db: Db, from: Date | null): Promise<Standing[]> {
  const total = sum(pointTransactions.amount).mapWith(Number);
  const rows = await db
    .select({ communityId: communities.id, name: communities.name, department: communities.department, value: total, count: countDistinct(pointTransactions.userId) })
    .from(pointTransactions)
    .innerJoin(communities, eq(communities.id, pointTransactions.communityId))
    .where(from ? gte(pointTransactions.createdAt, from) : undefined)
    .groupBy(communities.id)
    .orderBy(desc(total));
  return rows.filter((r) => r.value > 0);
}

async function votes(db: Db, week: string | null) {
  return db
    .select({ communityId: communities.id, name: communities.name, department: communities.department, average: avg(communityVotes.score).mapWith(Number), voters: countDistinct(communityVotes.userId) })
    .from(communityVotes)
    .innerJoin(communities, eq(communities.id, communityVotes.communityId))
    .innerJoin(users, eq(users.id, communityVotes.userId))
    .where(and(eq(users.banned, false), week ? gte(communityVotes.week, week) : undefined))
    .groupBy(communities.id);
}

/** Per-area signals for the progress score, in one pass per table. */
async function signals(db: Db, from: Date | null, only?: string) {
  const area = <T extends { communityId: string | null }>(rows: T[]) => new Map(rows.filter((r) => r.communityId).map((r) => [r.communityId!, r]));
  const inArea = (column: typeof reports.communityId | typeof cleanups.communityId | typeof sites.communityId) => (only ? eq(column, only) : undefined);
  const [reported, open, verified, siteRows] = await Promise.all([
    db.select({ communityId: reports.communityId, reported: count(), cleaned: sql<number>`SUM(${reports.status} = 'cleaned')`.mapWith(Number) })
      .from(reports).where(and(ne(reports.status, "rejected"), from ? gte(reports.createdAt, from) : undefined, inArea(reports.communityId))).groupBy(reports.communityId),
    db.select({ communityId: reports.communityId, openReports: count(), openWeight: sql<number>`SUM(CASE ${reports.severity} WHEN 'large' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END)`.mapWith(Number) })
      .from(reports).where(and(inArray(reports.status, ["open", "planned"]), inArea(reports.communityId))).groupBy(reports.communityId),
    db.select({ communityId: cleanups.communityId, verifiedCleanups: count() })
      .from(cleanups).where(and(eq(cleanups.status, "verified"), from ? gte(cleanups.verifiedAt, from) : undefined, inArea(cleanups.communityId))).groupBy(cleanups.communityId),
    db.select({ communityId: sites.communityId, activeSites: count(), workingSites: sql<number>`SUM(${sites.condition} = 'ok')`.mapWith(Number) })
      .from(sites).where(and(eq(sites.stage, "active"), inArea(sites.communityId))).groupBy(sites.communityId),
  ]);
  return { reported: area(reported), open: area(open), verified: area(verified), sites: area(siteRows) };
}

type Signals = Awaited<ReturnType<typeof signals>>;

export function progressOf(s: Signals, communityId: string, period: Period): Progress {
  const r = s.reported.get(communityId), o = s.open.get(communityId), v = s.verified.get(communityId), x = s.sites.get(communityId);
  const p: Progress = {
    score: null,
    reported: r?.reported ?? 0, cleaned: r?.cleaned ?? 0, verifiedCleanups: v?.verifiedCleanups ?? 0,
    openWeight: o?.openWeight ?? 0, openReports: o?.openReports ?? 0,
    activeSites: x?.activeSites ?? 0, workingSites: x?.workingSites ?? 0,
  };
  if (p.reported + p.verifiedCleanups < MIN_ACTIVITY) return p;
  const parts: [number, number | null][] = [
    [WEIGHTS.cleanedRate, p.reported ? p.cleaned / p.reported : null],
    [WEIGHTS.cleanups, Math.min(1, p.verifiedCleanups / CLEANUP_TARGET[period])],
    [WEIGHTS.openTrash, 1 - Math.min(1, p.openWeight / OPEN_LIMIT)],
    [WEIGHTS.sitesWorking, p.activeSites ? p.workingSites / p.activeSites : null],
  ];
  const known = parts.filter((x): x is [number, number] => x[1] !== null);
  const weight = known.reduce((a, [w]) => a + w, 0);
  p.score = Math.round((100 * known.reduce((a, [w, v]) => a + w * v, 0)) / weight);
  return p;
}

/** Ranked areas, best first, and how many areas have some data but not enough to rank. */
/** Haiti has 140 communes: every ranked area fits, so the map can colour them all. */
const MAX_ITEMS = 200;

/**
 * Ranked areas, best first, and `waiting`: areas with some activity that is not yet enough
 * to rank them (`notEnough` is how many).
 */
export async function ranking(db: Db, method: Method, period: Period, now = Date.now()): Promise<{ items: Standing[]; notEnough: number; waiting: string[] }> {
  if (method === "points") return { items: (await points(db, since(period, now))).slice(0, MAX_ITEMS), notEnough: 0, waiting: [] };
  if (method === "vote") {
    const rows = await votes(db, firstWeek(period, now));
    const items = rows.filter((r) => r.voters >= MIN_VOTERS)
      .map((r) => ({ communityId: r.communityId, name: r.name, department: r.department, value: Math.round(r.average * 10) / 10, count: r.voters }))
      .sort((a, b) => b.value - a.value || b.count - a.count);
    const waiting = rows.filter((r) => r.voters < MIN_VOTERS).map((r) => r.communityId);
    return { items: items.slice(0, MAX_ITEMS), notEnough: waiting.length, waiting };
  }
  const s = await signals(db, since(period, now));
  const ids = new Set([...s.reported.keys(), ...s.verified.keys()]);
  const names = ids.size ? await db.select({ id: communities.id, name: communities.name, department: communities.department }).from(communities).where(inArray(communities.id, [...ids])) : [];
  const items: Standing[] = [];
  for (const c of names) {
    const p = progressOf(s, c.id, period);
    if (p.score !== null) items.push({ communityId: c.id, name: c.name, department: c.department, value: p.score, count: p.reported + p.verifiedCleanups });
  }
  items.sort((a, b) => b.value - a.value || b.count - a.count);
  const ranked = new Set(items.map((i) => i.communityId));
  const waiting = names.filter((c) => !ranked.has(c.id)).map((c) => c.id);
  return { items: items.slice(0, MAX_ITEMS), notEnough: waiting.length, waiting };
}

/** One area's numbers for its page: this month's progress, votes, points and ranks. */
export async function standingOf(db: Db, communityId: string, now = Date.now()) {
  const month = since("month", now);
  const [progress, voteMonth, voteWeek, pointsMonth, ranks] = await Promise.all([
    signals(db, month, communityId).then((s) => progressOf(s, communityId, "month")),
    votes(db, firstWeek("month", now)).then((r) => r.find((x) => x.communityId === communityId)),
    votes(db, firstWeek("week", now)).then((r) => r.find((x) => x.communityId === communityId)),
    points(db, month).then((r) => r.find((x) => x.communityId === communityId)),
    Promise.all(METHODS.map(async (m) => {
      const { items } = await ranking(db, m, "month", now);
      const at = items.findIndex((i) => i.communityId === communityId);
      return [m, at < 0 ? null : { place: at + 1, of: items.length }] as const;
    })),
  ]);
  const shown = (v: typeof voteMonth) => (v && v.voters >= MIN_VOTERS ? Math.round(v.average * 10) / 10 : null);
  return {
    progress,
    vote: { month: shown(voteMonth), monthVoters: voteMonth?.voters ?? 0, week: shown(voteWeek), weekVoters: voteWeek?.voters ?? 0 },
    points: { month: pointsMonth?.value ?? 0, contributors: pointsMonth?.count ?? 0 },
    ranks: Object.fromEntries(ranks) as Record<Method, { place: number; of: number } | null>,
  };
}
