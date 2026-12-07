import { PublicApiError, publicApi } from './public-api.server';
import { isId, statuses, type CleanupCardData, type CleanupDetail, type Community, type Cursor, type TeamCardData, type TeamCursor, type TeamDetail } from './directories';

function row(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicApiError('unavailable');return value as Record<string, unknown>; }
function text(value: unknown, max = 1500): string { if (typeof value !== 'string' || value.length > max) throw new PublicApiError('unavailable');return value; }
function id(value: unknown) { const v = text(value, 64);if (!isId(v)) throw new PublicApiError('unavailable');return v; }
function integer(value: unknown) { if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new PublicApiError('unavailable');return value; }
function nullableText(value: unknown) { return value === null ? null : text(value); }
function nullableId(value: unknown) { return value === null ? null : id(value); }
function date(value: unknown) { const v = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : value;const n = integer(v);if (n > 8_640_000_000_000_000) throw new PublicApiError('unavailable');return n; }
function image(value: unknown) {
  if (value === null) return null;
  const raw = text(value, 2048);
  try { const url = raw.startsWith('/media/') ? new URL(raw, process.env.LAKAY_API_URL) : new URL(raw);if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error();return url.href; }
  catch { return null; }
}
function cleanup(value: unknown): CleanupCardData {
  const r = row(value), status = text(r.status);
  if (!Object.hasOwn(statuses, status)) throw new PublicApiError('unavailable');
  return { id: id(r.id), title: text(r.title, 80), communityId: nullableId(r.communityId), communityName: nullableText(r.communityName), teamId: nullableId(r.teamId), teamName: nullableText(r.teamName),
    startsAt: date(r.startsAt), status: status as CleanupCardData['status'], participants: integer(r.participants), bagsCollected: r.bagsCollected === null ? null : integer(r.bagsCollected), verifiedAt: r.verifiedAt === null ? null : date(r.verifiedAt),
    beforeUrl: status === 'verified' ? image(r.beforeUrl) : null, afterUrl: status === 'verified' ? image(r.afterUrl) : null };
}
function team(value: unknown): TeamCardData {
  const r = row(value);
  return { id: id(r.id), name: text(r.name, 80), description: text(r.description, 500), communityId: id(r.communityId), communityName: text(r.communityName), members: integer(r.members), verified: integer(r.verified) };
}
function array(value: unknown, max = 20) { if (!Array.isArray(value) || value.length > max) throw new PublicApiError('unavailable');return value as unknown[]; }
function page<T>(value: unknown, parse: (v: unknown) => T, field: 'at'): { items: T[]; nextCursor: Cursor | null };
function page<T>(value: unknown, parse: (v: unknown) => T, field: 'createdAt'): { items: T[]; nextCursor: TeamCursor | null };
function page<T>(value: unknown, parse: (v: unknown) => T, field: 'at' | 'createdAt') {
  const r = row(value), items = array(r.items).map(parse), c = r.nextCursor === null ? null : row(r.nextCursor);
  const nextCursor = c ? field === 'at' ? { at: date(c.at), id: id(c.id) } : { createdAt: date(c.createdAt), id: id(c.id) } : null;
  return { items, nextCursor };
}
export async function communities() {
  return array(await publicApi('communities.list'), 200).map(v => { const r = row(v);return { id: id(r.id), name: text(r.name) } satisfies Community; });
}
export async function cleanupDirectory(input: { scope: 'upcoming' | 'verified'; communityId?: string; teamId?: string; cursor?: Cursor }) {
  return page(await publicApi('cleanups.directory', input), cleanup, 'at');
}
export async function cleanupDetail(cleanupId: string): Promise<CleanupDetail> {
  const r = row(await publicApi('cleanups.publicGet', { id: cleanupId }));
  if (typeof r.lat !== 'number' || typeof r.lng !== 'number' || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || Math.abs(r.lat) > 90 || Math.abs(r.lng) > 180) throw new PublicApiError('unavailable');
  return { ...cleanup(r), description: nullableText(r.description), lat: r.lat, lng: r.lng, organizerName: text(r.organizerName) };
}
export async function teamDirectory(input: { communityId?: string; cursor?: TeamCursor }) {
  return page(await publicApi('teams.list', input), team, 'createdAt');
}
export async function teamDetail(teamId: string): Promise<TeamDetail> {
  const r = row(await publicApi('teams.get', { id: teamId, accountId: null }));
  return { ...team(r), ownerName: text(r.ownerName), bags: integer(r.bags) };
}
