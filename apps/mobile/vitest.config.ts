import { defineConfig } from "vitest/config";

// Only pure logic is unit-tested here; screens are exercised on a device.
export default defineConfig({ test: { include: ["lib/**/*.test.ts"] } });
