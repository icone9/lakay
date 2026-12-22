export const methods = {
  points: { label: 'Pwen', unit: 'pwen', count: 'patisipan', explain: 'Pwen moun nan zòn nan fè ak rapò, netwayaj ak vizit depo. Sa montre ki zòn ki pi aktif, pa ki zòn ki pi pwòp.' },
  vote: { label: 'Vòt', unit: '/ 5', count: 'vòt', explain: 'Moun ki rete nan zòn nan bay nòt pwòpte li chak semèn, 1 (sal anpil) rive 5 (pwòp anpil). Yon moun, yon vòt pa semèn. Fòk gen omwen 3 moun ki vote.' },
  progress: { label: 'Pwogrè', unit: '/ 100', count: 'aksyon', explain: 'Yon nòt sou 100 ki soti nan sa aplikasyon an wè: fatra rapòte ki netwaye, netwayaj verifye, fatra ki toujou la, ak depo fatra ki mache.' },
} as const;
export const periods = { week: 'Semèn sa', month: 'Mwa sa', all: 'Tout tan' } as const;
export type Method = keyof typeof methods;
export type Period = keyof typeof periods;
export type Standing = { communityId: string; name: string; department: string; value: number; count: number };
export type Rank = { place: number; of: number } | null;
export type AreaDetail = {
  id: string; name: string; official: string; department: string;
  progress: { score: number | null; reported: number; cleaned: number; verifiedCleanups: number; openWeight: number; openReports: number; activeSites: number; workingSites: number };
  vote: { month: number | null; monthVoters: number; week: number | null; weekVoters: number };
  points: { month: number; contributors: number };
  ranks: Record<Method, Rank>;
  totals: { cleanups: number; bags: number; teams: number; providers: number };
};
export const siteKinds = { collection: 'Pwen kamyon', bin: 'Poubèl', dump: 'Depotwa', recycling: 'Resiklaj', compost: 'Konpòs' } as const;
export const siteConditions = { ok: 'Li bon', full: 'Li plen', closed: 'Li fèmen' } as const;
export type AreaSite = { id: string; kind: keyof typeof siteKinds; name: string; stage: 'proposed' | 'active'; condition: keyof typeof siteConditions; verified: boolean };

export function readRanking(url: string) {
  const p = new URL(url).searchParams, method = p.get('method') || 'points', period = p.get('period') || 'month';
  if (!Object.hasOwn(methods, method) || !Object.hasOwn(periods, period)) throw new Response('Lyen sa a pa valab.', { status: 400 });
  return { method: method as Method, period: period as Period };
}
export function rankingUrl(method: Method, period: Period) {
  const p = new URLSearchParams();if (method !== 'points') p.set('method', method);if (period !== 'month') p.set('period', period);
  return '/ranking' + (p.size ? '?' + p.toString() : '');
}
export function formatValue(method: Method, value: number) {
  return method === 'vote' ? new Intl.NumberFormat('fr-HT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) : new Intl.NumberFormat('fr-HT').format(value);
}
