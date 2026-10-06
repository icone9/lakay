import { httpBatchLink } from "@trpc/client";
import { sessionCookieHeader } from "./auth";
import { getApiUrl } from "./config";
import { trpc } from "./trpc";

/** One client for the app: the React hooks use it, and so does the offline queue. */
export const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: `${getApiUrl()}/trpc`,
      // Web preview only: the API is another origin, so cookies must be opted in.
      fetch: (input, init) => fetch(input, { ...init, credentials: "include" }),
      headers: sessionCookieHeader,
    }),
  ],
});
