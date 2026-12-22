import { publicApi, PublicApiError } from './public-api.server';
import { isId } from './directories';
import { methods, siteConditions, siteKinds, type AreaDetail, type AreaSite, type Method, type Period, type Rank, type Standing } from './areas';

function invalid(): never { throw new PublicApiError('unavailable'); }
function row(v: unknown): Record<string, unknown> { return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid(); }
function text(v: unknown, max = 200) { return typeof v === 'string' && v.length <= max ? v : invalid(); }
function id(v: unknown) { const s = text(v, 64);return isId(s) ? s : invalid(); }
function num(v: unknown, max = 1e12) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : invalid(); }
function int(v: unknown, max = 1e12) { const n = num(v, max);return Number.isSafeInteger(n) ? n : invalid(); }
function array(v: unknown, max: number) { return Array.isArray(v) && v.length <= max ? v as unknown[] : invalid(); }
function score(v: unknown, max: number) { return v === null ? null : num(v, max); }
function rank(v: unknown): Rank { if (v === null) return null;const r = row(v);return { place: int(r.place, 10_000), of: int(r.of, 10_000) }; }

/** Only names, departments and aggregate numbers cross over: never voters or contributors. */
export async function areaRanking(method: Method, period: Period) {
  const r = row(await publicApi('communities.ranking', { method, period }));
  const max = method === 'vote' ? 5 : method === 'progress' ? 100 : 1e12;
  const items: Standing[] = array(r.items, 200).map(v => { const x = row(v);return { communityId: id(x.communityId), name: text(x.name), department: text(x.department, 80), value: num(x.value, max), count: int(x.count) }; });
  // Areas with some activity, not yet enough to rank: grey on the map. An older API has none.
  const waiting = r.waiting === undefined ? [] : array(r.waiting, 200).map(id);
  return { items, notEnough: int(r.notEnough, 10_000), waiting };
}
export async function areaDetail(areaId: string): Promise<AreaDetail> {
  const r = row(await publicApi('communities.get', { id: areaId })), p = row(r.progress), v = row(r.vote), pt = row(r.points), rk = row(r.ranks), t = row(r.totals);
  return {
    id: id(r.id), name: text(r.name), official: text(r.official), department: text(r.department, 80),
    progress: { score: score(p.score, 100), reported: int(p.reported), cleaned: int(p.cleaned), verifiedCleanups: int(p.verifiedCleanups), openWeight: int(p.openWeight), openReports: int(p.openReports), activeSites: int(p.activeSites), workingSites: int(p.workingSites) },
    vote: { month: score(v.month, 5), monthVoters: int(v.monthVoters), week: score(v.week, 5), weekVoters: int(v.weekVoters) },
    points: { month: num(pt.month), contributors: int(pt.contributors) },
    ranks: Object.fromEntries((Object.keys(methods) as Method[]).map(m => [m, rank(rk[m])])) as Record<Method, Rank>,
    totals: { cleanups: int(t.cleanups), bags: int(t.bags), teams: int(t.teams), providers: int(t.providers) },
  };
}
export async function areaSites(areaId: string): Promise<AreaSite[]> {
  return array(await publicApi('communities.sites', { id: areaId }), 40).map(v => {
    const s = row(v), kind = text(s.kind, 20), condition = text(s.condition, 20), stage = text(s.stage, 20);
    if (!Object.hasOwn(siteKinds, kind) || !Object.hasOwn(siteConditions, condition) || !['proposed', 'active'].includes(stage)) invalid();
    return { id: id(s.id), kind: kind as AreaSite['kind'], name: text(s.name, 120), stage: stage as AreaSite['stage'], condition: condition as AreaSite['condition'], verified: s.verifiedAt !== null };
  });
}
