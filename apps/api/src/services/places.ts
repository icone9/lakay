import { placeUpdates, reports, type Db } from "@lakay/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { fail } from "../lib/trpc";

export async function resolvePlace(db: Db, reportId: string) {
  const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
  if (!report) fail("NOT_FOUND", "not_found");
  return { report, placeId: report.placeId ?? report.id };
}

export async function latestPlaceReport(db: Db, placeId: string) {
  const [latest] = await db.select({ report: reports }).from(placeUpdates)
    .innerJoin(reports, eq(reports.id, placeUpdates.reportId))
    .where(and(eq(placeUpdates.placeId, placeId), inArray(placeUpdates.kind, ["reported", "dumping_returned"])))
    .orderBy(desc(placeUpdates.seq)).limit(1);
  if (latest) return latest.report;
  return (await resolvePlace(db, placeId)).report;
}
