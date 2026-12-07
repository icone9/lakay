export const statuses = {
  planned: 'Pwograme', active: 'An kou', submitted: 'Ap tann verifikasyon', verified: 'Verifye', cancelled: 'Anile', rejected: 'Pa verifye',
} as const;
export type CleanupStatus = keyof typeof statuses;
export type Cursor = { at: number; id: string };
export type TeamCursor = { createdAt: number; id: string };
export type Community = { id: string; name: string };
export type CleanupCardData = {
  id: string; title: string; communityId: string | null; communityName: string | null; teamId: string | null; teamName: string | null;
  startsAt: number; status: CleanupStatus; participants: number; bagsCollected: number | null; verifiedAt: number | null; beforeUrl: string | null; afterUrl: string | null;
};
export type CleanupDetail = CleanupCardData & { description: string | null; lat: number; lng: number; organizerName: string };
export type TeamCardData = { id: string; name: string; description: string; communityId: string; communityName: string; members: number; verified: number };
export type TeamDetail = TeamCardData & { ownerName: string; bags: number };

export function isId(value: string) { return /^[\w-]{1,64}$/.test(value); }
export function readFilters(url: string, team = false) {
  const search = new URL(url).searchParams;
  const communityId = search.get('community') || undefined;
  if (communityId && !isId(communityId)) throw new Response('Komin sa a pa valab.', { status: 400 });
  const scope = search.get('scope') || 'upcoming';
  if (!team && scope !== 'upcoming' && scope !== 'verified') throw new Response('Lis sa a pa valab.', { status: 400 });
  const raw = search.get('cursor');
  let cursor: Cursor | TeamCursor | undefined;
  if (raw) {
    try {
      if (raw.length > 256) throw Error();
      const c = JSON.parse(raw) as Record<string, unknown>, field = team ? 'createdAt' : 'at';
      if (typeof c.id !== 'string' || !isId(c.id) || typeof c[field] !== 'number' || !Number.isSafeInteger(c[field]) || c[field] < 0 || c[field] > 8_640_000_000_000_000) throw Error();
      cursor = team ? { id: c.id, createdAt: c[field] as number } : { id: c.id, at: c[field] as number };
    } catch { throw new Response('Lyen paj sa a pa valab.', { status: 400 }); }
  }
  return { communityId, scope: scope as 'upcoming' | 'verified', cursor };
}

export function pageUrl(path: string, input: { communityId?: string; scope?: string; cursor?: Cursor | TeamCursor | null }) {
  const params = new URLSearchParams();
  if (input.communityId) params.set('community', input.communityId);
  if (input.scope) params.set('scope', input.scope);
  if (input.cursor) params.set('cursor', JSON.stringify(input.cursor));
  const query = params.toString();
  return path + (query ? `?${query}` : '');
}

export function when(value: number, dateOnly = false) {
  return new Intl.DateTimeFormat('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'medium', ...(dateOnly ? {} : { timeStyle: 'short' as const }) }).format(value);
}
export function count(value: number) { return new Intl.NumberFormat('fr-HT').format(value); }

export function pageMeta(title: string, description: string, origin: string | null, path: string, noindex = false) {
  return [{ title: `${title} · Lakay` }, { name: 'description', content: description }, { property: 'og:title', content: `${title} · Lakay` }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, ...(origin ? [{ tagName: 'link', rel: 'canonical', href: `${origin}${path}` }, { property: 'og:url', content: `${origin}${path}` }] : []), ...(noindex ? [{ name: 'robots', content: 'noindex' }] : [])];
}
