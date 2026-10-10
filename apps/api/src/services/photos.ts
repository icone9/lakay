import { cleanups, photos, reports, siteChecks, sites, type Db } from "@lakay/db";
import { eq, or } from "drizzle-orm";
import { fail } from "../lib/trpc";

/**
 * Checks that a photo exists, belongs to the user, and isn't already the evidence for
 * another report, cleanup or site. Combined with the unique sha256 on upload, one picture
 * can back exactly one thing.
 */
export async function assertPhotoUsable(db: Db, userId: string, photoId: string) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId));
  if (!photo || photo.userId !== userId) fail("BAD_REQUEST", "photo_invalid");

  const [inReport] = await db
    .select({ id: reports.id })
    .from(reports)
    .where(eq(reports.photoId, photoId))
    .limit(1);
  const [inCleanup] = await db
    .select({ id: cleanups.id })
    .from(cleanups)
    .where(or(eq(cleanups.beforePhotoId, photoId), eq(cleanups.afterPhotoId, photoId)))
    .limit(1);
  const [inSite] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(eq(sites.photoId, photoId))
    .limit(1);
  const [inCheck] = await db
    .select({ id: siteChecks.id })
    .from(siteChecks)
    .where(eq(siteChecks.photoId, photoId))
    .limit(1);
  if (inReport || inCleanup || inSite || inCheck) fail("CONFLICT", "photo_reused");
  return photo;
}
