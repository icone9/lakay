import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ReportCategory, Severity } from "@lakay/db/constants";
import { TRPCClientError } from "@trpc/client";
import { File, Paths } from "expo-file-system";
import * as Network from "expo-network";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { UploadError, uploadPhoto } from "./photos";
import { MAX_ATTEMPTS, newClientId, trpcFailureAction } from "./queue-policy";
import { trpcClient } from "./trpc-client";

/**
 * Offline-first hotspot reports. A report is saved on the phone first (photo copied
 * into app storage so the OS can't clean it up), then sent whenever there is signal.
 * The server dedupes by `clientId`, so a send that times out after succeeding is
 * harmless to repeat.
 */

export type QueuedReport = {
  clientId: string;
  photoUri: string;
  photoId?: string;
  lat: number;
  lng: number;
  category: ReportCategory;
  severity: Severity;
  note?: string;
  previousReportId?: string;
  attempts: number;
};

export type SendOutcome =
  | { status: "sent"; id: string }
  | { status: "duplicate"; existingId: string }
  | { status: "dropped"; error: string };

const STORAGE_KEY = "lakay.reportQueue";

let items: QueuedReport[] = [];
let loaded: Promise<void> | null = null;
let flushing: Promise<Map<string, SendOutcome>> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function load() {
  loaded ??= AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      items = raw ? (JSON.parse(raw) as QueuedReport[]) : [];
    })
    .catch(() => {
      items = [];
    })
    .finally(emit);
  return loaded;
}

async function save(next: QueuedReport[]) {
  items = next;
  emit();
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

function deleteLocal(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone.
  }
}

export async function enqueueReport(
  report: Omit<QueuedReport, "clientId" | "attempts" | "photoUri"> & { photoUri: string },
): Promise<string> {
  await load();
  const clientId = newClientId();
  const source = new File(report.photoUri);
  const kept = new File(Paths.document, `report-${clientId}.jpg`);
  source.copy(kept);
  await save([...items, { ...report, photoUri: kept.uri, clientId, attempts: 0 }]);
  return clientId;
}

async function sendOne(item: QueuedReport): Promise<SendOutcome | "wait"> {
  let photoId = item.photoId;
  if (!photoId) {
    try {
      photoId = (await uploadPhoto(item.photoUri, item)).id;
    } catch (error) {
      if (error instanceof UploadError && error.permanent) {
        return { status: "dropped", error: error.message };
      }
      return "wait";
    }
    // Remember it so a later retry doesn't re-upload the bytes.
    await save(items.map((i) => (i.clientId === item.clientId ? { ...i, photoId } : i)));
  }

  try {
    const result = await trpcClient.reports.create.mutate({
      clientId: item.clientId,
      photoId,
      lat: item.lat,
      lng: item.lng,
      category: item.category,
      severity: item.severity,
      note: item.note,
      previousReportId: item.previousReportId,
    });
    return result.duplicateOf
      ? { status: "duplicate", existingId: result.duplicateOf }
      : { status: "sent", id: result.id! };
  } catch (error) {
    if (error instanceof TRPCClientError) {
      const code = (error.data as { code?: string } | undefined)?.code;
      if (trpcFailureAction(code) === "drop") {
        return { status: "dropped", error: error.message };
      }
    }
    return "wait";
  }
}

/** Sends what it can, in order. Concurrent calls share one run. */
export function flushReports(): Promise<Map<string, SendOutcome>> {
  flushing ??= (async () => {
    await load();
    const outcomes = new Map<string, SendOutcome>();
    for (const item of [...items]) {
      const outcome = await sendOne(item);
      if (outcome === "wait") {
        const attempts = item.attempts + 1;
        if (attempts < MAX_ATTEMPTS) {
          await save(items.map((i) => (i.clientId === item.clientId ? { ...i, attempts } : i)));
          break; // Probably offline: the rest would fail the same way.
        }
        outcomes.set(item.clientId, { status: "dropped", error: "generic" });
      } else {
        outcomes.set(item.clientId, outcome);
      }
      deleteLocal(item.photoUri);
      await save(items.filter((i) => i.clientId !== item.clientId));
    }
    return outcomes;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => listeners.delete(listener);
}

/** Number of reports still on the phone. Also keeps the queue flushing in the background. */
export function usePendingReports(enabled: boolean): number {
  const count = useSyncExternalStore(subscribe, () => items.length);

  useEffect(() => {
    if (!enabled) return;
    void flushReports();
    const net = Network.addNetworkStateListener((state) => {
      if (state.isConnected) void flushReports();
    });
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") void flushReports();
    });
    return () => {
      net.remove();
      app.remove();
    };
  }, [enabled]);

  return count;
}
