import { localDb } from "./local";
import { COMMUNITIES } from "./communities";
import { sql } from "drizzle-orm";
import { communities } from "./index";

const { db, dispose } = await localDb();

try {
  for (const c of COMMUNITIES) await db
    .insert(communities)
    .values({ id: c.slug, ...c })
    // Re-running refreshes names and coordinates; ids never change, so users keep their commune.
    .onConflictDoUpdate({
      target: communities.id,
      set: {
        name: sql`excluded.name`,
        official: sql`excluded.official`,
        department: sql`excluded.department`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
      },
    });

  console.log(`Seeded ${COMMUNITIES.length} communities into local D1`);

} finally {
  await dispose();
}
