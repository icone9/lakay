import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // D1 queries cross the local workerd bridge; allow time for full cleanup flows.
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
