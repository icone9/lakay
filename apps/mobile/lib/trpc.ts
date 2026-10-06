import { createTRPCReact } from "@trpc/react-query";
// Type-only: erased at build time, so no server code reaches the bundle.
import type { AppRouter } from "@lakay/api/src/routers/index";

export const trpc = createTRPCReact<AppRouter>();
