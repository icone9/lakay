import { isId } from './directories';
export type ServiceArea = { communityId: string; details: string };
export type Provider = { id: string; name: string; description: string; disposalPolicy: string; serviceAreas: ServiceArea[] };
export type CollectionPlan = { id: string; name: string; description: string; priceMinor: number; weekdays: number[]; windowStart: string; windowEnd: string; bagsPerPickup: number; acceptedWaste: string; excludedWaste: string; terms: string };
export type ProviderDetail = Provider & { plans: CollectionPlan[] };
export const weekdays = ['Dimanch', 'Lendi', 'Madi', 'Mèkredi', 'Jedi', 'Vandredi', 'Samdi'];
export function money(minor: number) { return new Intl.NumberFormat('fr-HT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100) + ' HTG'; }
export function readProviderFilters(url: string) {
  const p = new URL(url).searchParams, communityId = p.get('community') || undefined, cursor = p.get('cursor') || undefined;
  if ((communityId && !isId(communityId)) || (cursor && !isId(cursor))) throw new Response('Lyen sa a pa valab.', { status: 400 });
  return { communityId, cursor };
}
export function providerPageUrl({ communityId, cursor }: { communityId?: string; cursor?: string | null }) {
  const p = new URLSearchParams();if (communityId) p.set('community', communityId);if (cursor) p.set('cursor', cursor);
  return '/providers' + (p.size ? '?' + p.toString() : '');
}
