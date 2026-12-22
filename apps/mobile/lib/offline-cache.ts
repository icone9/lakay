import { onlineManager, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * What the app keeps on the phone between launches, so the last things seen still show
 * without a connection. Public browsing only: the phone's storage is not encrypted, so
 * nothing about the user (profile, invoices, payouts, households, votes) is ever kept.
 */
export const KEPT_PROCEDURES = [
  "reports.inBounds",
  "cleanups.inBounds",
  "sites.inBounds",
  "communities.list",
  "communities.ranking",
  "communities.get",
  "communities.sites",
  "cleanups.directory",
  "teams.list",
] as const;

/** Kept this long, then dropped. */
export const KEEP_FOR_MS = 3 * 24 * 60 * 60 * 1000;
/** Bump when the shape of what is kept changes: older copies are then thrown away. */
export const CACHE_VERSION = "lakay-offline-1";

/** tRPC keys start with the procedure's path: [["reports", "inBounds"], { input, type }]. */
export function procedureOf(key: QueryKey): string | null {
  const path = key[0];
  return Array.isArray(path) && path.every((p) => typeof p === "string") ? path.join(".") : null;
}

export function isKept(key: QueryKey): boolean {
  const name = procedureOf(key);
  return name !== null && (KEPT_PROCEDURES as readonly string[]).includes(name);
}

export const shouldKeep = (query: Query) => query.state.status === "success" && isKept(query.queryKey);

/**
 * Every place of one map list already loaded, wherever the map was: the map asks for the
 * exact region on screen, which rarely matches a kept one after a restart. Undefined when
 * there is none.
 */
export function everyLoaded<T extends { id: string }>(client: QueryClient, procedure: string): T[] | undefined {
  const seen = new Map<string, T>();
  for (const [key, data] of client.getQueriesData<T[]>({ predicate: (q) => procedureOf(q.queryKey) === procedure })) {
    if (procedureOf(key) !== procedure || !Array.isArray(data)) continue;
    for (const item of data) if (item && typeof item.id === "string") seen.set(item.id, item);
  }
  return seen.size ? [...seen.values()] : undefined;
}

/** Whether React Query thinks there is a connection (lib/api-provider.tsx feeds it). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (change) => onlineManager.subscribe(change),
    () => onlineManager.isOnline(),
    () => true,
  );
}
