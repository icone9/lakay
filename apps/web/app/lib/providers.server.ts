import { publicApi, PublicApiError } from './public-api.server';
import { isId } from './directories';
import type { CollectionPlan, Provider, ProviderDetail } from './providers';
function invalid(): never { throw new PublicApiError('unavailable'); }
function row(v: unknown): Record<string, unknown> { return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid(); }
function text(v: unknown, max = 1500) { return typeof v === 'string' && v.length <= max ? v : invalid(); }
function id(v: unknown) { const s = text(v, 64);return isId(s) ? s : invalid(); }
function integer(v: unknown, min: number, max: number) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : invalid(); }
function array(v: unknown, max: number) { return Array.isArray(v) && v.length <= max ? v as unknown[] : invalid(); }
function provider(v: unknown): Provider {
  const r = row(v), serviceAreas = array(r.serviceAreas, 20).map(v => { const a = row(v);return { communityId: id(a.communityId), details: text(a.details, 200) }; });
  if (!serviceAreas.length || new Set(serviceAreas.map(a => a.communityId)).size !== serviceAreas.length) invalid();
  return { id: id(r.id), name: text(r.name, 80), description: text(r.description, 1000), disposalPolicy: text(r.disposalPolicy, 1000), serviceAreas };
}
function plan(v: unknown): CollectionPlan {
  const r = row(v);
  if (r.currency !== 'HTG' || r.billingPeriod !== 'monthly' || r.status !== 'published') invalid();
  const weekdays = array(r.weekdays, 7).map(v => integer(v, 0, 6)).sort((a,b) => a-b);
  const windowStart = text(r.windowStart, 5), windowEnd = text(r.windowEnd, 5);
  if (!weekdays.length || new Set(weekdays).size !== weekdays.length || ![windowStart, windowEnd].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || windowStart >= windowEnd) invalid();
  return { id: id(r.id), name: text(r.name, 80), description: text(r.description, 1000), priceMinor: integer(r.priceMinor, 1, 100_000_000), weekdays, windowStart, windowEnd, bagsPerPickup: integer(r.bagsPerPickup, 1, 100), acceptedWaste: text(r.acceptedWaste, 500), excludedWaste: text(r.excludedWaste, 500), terms: text(r.terms) };
}
/** Select only public presentation fields; never serialize private account or billing objects. */
export async function providerDirectory(input: { communityId?: string; cursor?: string }) {
  const r = row(await publicApi('providers.list', input));
  return { items: array(r.items, 20).map(provider), nextCursor: r.nextCursor === null ? null : id(r.nextCursor) };
}
export async function providerDetail(providerId: string): Promise<ProviderDetail> {
  const r = row(await publicApi('providers.get', { id: providerId, accountId: null }));
  return { ...provider(r), plans: array(r.plans, 50).filter(v => row(v).status === 'published').map(plan) };
}
