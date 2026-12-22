import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import * as Network from "expo-network";
import { type ReactNode, useEffect, useState } from "react";
import { AppState } from "react-native";
import { CACHE_VERSION, KEEP_FOR_MS, shouldKeep } from "./offline-cache";
import { trpc } from "./trpc";
import { trpcClient } from "./trpc-client";

// React Query pauses and resumes with connectivity instead of failing on a bad signal.
onlineManager.setEventListener((setOnline) => {
  const sub = Network.addNetworkStateListener((state) =>
    setOnline(Boolean(state.isConnected && state.isInternetReachable !== false)),
  );
  return () => sub.remove();
});

// Public lists seen last are kept on the phone (lib/offline-cache.ts), for when there is no signal.
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "lakay-query-cache", throttleTime: 2000 });

export function ApiProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
    return () => sub.remove();
  }, []);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Kept in memory as long as on the phone, or a list would be dropped before it is saved.
          queries: { staleTime: 30_000, retry: 2, gcTime: KEEP_FOR_MS },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister, maxAge: KEEP_FOR_MS, buster: CACHE_VERSION, dehydrateOptions: { shouldDehydrateQuery: shouldKeep } }}
      >
        {children}
      </PersistQueryClientProvider>
    </trpc.Provider>
  );
}
