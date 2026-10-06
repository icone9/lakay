import { focusManager, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Network from "expo-network";
import { type ReactNode, useEffect, useState } from "react";
import { AppState } from "react-native";
import { trpc } from "./trpc";
import { trpcClient } from "./trpc-client";

// React Query pauses and resumes with connectivity instead of failing on a bad signal.
onlineManager.setEventListener((setOnline) => {
  const sub = Network.addNetworkStateListener((state) =>
    setOnline(Boolean(state.isConnected && state.isInternetReachable !== false)),
  );
  return () => sub.remove();
});

export function ApiProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
    return () => sub.remove();
  }, []);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 2 },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}
