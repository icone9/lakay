import { resolve } from "node:path";
import { createClient } from "@libsql/client";
import dotenv from "dotenv";
import { COMMUNITIES } from "./communities";
import { sql } from "drizzle-orm";
import { communities, createDb } from "./index";

dotenv.config({ path: resolve("../../apps/api/.env") });

const rawUrl = process.env.DATABASE_URL ?? "file:./local.db";
const url = rawUrl.startsWith("file:")
  ? `file:${resolve("../../apps/api", rawUrl.slice(5))}`
  : rawUrl;

const db = createDb(
  createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined }),
);

await db
  .insert(communities)
  .values(COMMUNITIES.map((c) => ({ id: c.slug, ...c })))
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

console.log(`Seeded ${COMMUNITIES.length} communities into ${url}`);
