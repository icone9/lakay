import { cleanups, communities, photos, teams, users } from '@lakay/db';
import { and, asc, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Context } from '../lib/context';
import { mediaUrl } from '../lib/config';
import { fail, publicProcedure } from '../lib/trpc';

const id = z.string().regex(/^[\w-]{1,64}$/);
const fields = {
  id: cleanups.id, title: cleanups.title, communityId: cleanups.communityId,
  communityName: communities.name, teamId: cleanups.teamId, teamName: teams.name,
  startsAt: cleanups.startsAt, status: cleanups.status, bagsCollected: cleanups.bagsCollected,
  verifiedAt: cleanups.verifiedAt, beforePhotoId: cleanups.beforePhotoId, afterPhotoId: cleanups.afterPhotoId,
  participants: sql<number>`(SELECT COUNT(*) FROM cleanup_participants p WHERE p.cleanup_id=${cleanups.id}
    AND (${cleanups.status}!='verified' OR p.confirmed_at IS NOT NULL OR p.user_id=${cleanups.organizerId}))`.mapWith(Number),
};

async function publicPhotos(ctx: Context, rows: { status: string; beforePhotoId: string | null; afterPhotoId: string | null }[]) {
  const ids = [...new Set(rows.filter(r => r.status === 'verified').flatMap(r => [r.beforePhotoId, r.afterPhotoId]).filter((v): v is string => !!v))];
  const records = ids.length ? await ctx.db.select({ id: photos.id, key: photos.key }).from(photos).where(inArray(photos.id, ids)) : [];
  return new Map(records.map(p => [p.id, mediaUrl(ctx.config, p.key)]));
}

function publicRow<T extends { startsAt: Date; verifiedAt: Date | null; status: string; beforePhotoId: string | null; afterPhotoId: string | null }>(row: T, urls: Map<string, string>) {
  const { beforePhotoId, afterPhotoId, ...rest } = row;
  return { ...rest, startsAt: row.startsAt.getTime(), verifiedAt: row.verifiedAt?.getTime() ?? null,
    beforeUrl: row.status === 'verified' && beforePhotoId ? urls.get(beforePhotoId) ?? null : null,
    afterUrl: row.status === 'verified' && afterPhotoId ? urls.get(afterPhotoId) ?? null : null };
}

/** Anonymous website queries: no participant identities, review notes, account state or financial data. */
export const publicCleanupQueries = {
  directory: publicProcedure.input(z.object({
    communityId: id.optional(), teamId: id.optional(), scope: z.enum(['upcoming', 'verified']).default('upcoming'),
    cursor: z.object({ at: z.number().int().min(0).max(8_640_000_000_000_000), id }).optional(),
  })).query(async ({ ctx, input }) => {
    const upcoming = input.scope === 'upcoming';
    const order = upcoming ? cleanups.startsAt : cleanups.verifiedAt;
    const rows = await ctx.db.select(fields).from(cleanups)
      .leftJoin(communities, eq(communities.id, cleanups.communityId)).leftJoin(teams, eq(teams.id, cleanups.teamId))
      .where(and(
        input.communityId ? eq(cleanups.communityId, input.communityId) : undefined,
        input.teamId ? eq(cleanups.teamId, input.teamId) : undefined,
        upcoming ? or(eq(cleanups.status, 'active'), and(eq(cleanups.status, 'planned'), gt(cleanups.startsAt, new Date()))) : and(eq(cleanups.status, 'verified'), sql`${cleanups.verifiedAt} IS NOT NULL`),
        input.cursor ? or(upcoming ? gt(order, new Date(input.cursor.at)) : lt(order, new Date(input.cursor.at)), and(eq(order, new Date(input.cursor.at)), upcoming ? gt(cleanups.id, input.cursor.id) : lt(cleanups.id, input.cursor.id))) : undefined,
      )).orderBy(upcoming ? asc(order) : desc(order), upcoming ? asc(cleanups.id) : desc(cleanups.id)).limit(21);
    const page = rows.slice(0, 20), last = page.at(-1), urls = await publicPhotos(ctx, page);
    return { items: page.map(r => publicRow(r, urls)), nextCursor: rows.length > 20 && last ? { at: (upcoming ? last.startsAt : last.verifiedAt!).getTime(), id: last.id } : null };
  }),
  publicGet: publicProcedure.input(z.object({ id })).query(async ({ ctx, input }) => {
    const [row] = await ctx.db.select({ ...fields, description: cleanups.description, lat: cleanups.lat, lng: cleanups.lng, organizerName: users.name })
      .from(cleanups).innerJoin(users, eq(users.id, cleanups.organizerId))
      .leftJoin(communities, eq(communities.id, cleanups.communityId)).leftJoin(teams, eq(teams.id, cleanups.teamId))
      .where(eq(cleanups.id, input.id));
    if (!row) fail('NOT_FOUND', 'not_found');
    return publicRow(row, await publicPhotos(ctx, [row]));
  }),
};
