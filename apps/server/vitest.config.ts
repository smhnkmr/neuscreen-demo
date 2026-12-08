import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // Every test file gets a fresh module graph, so app-level singletons
    // (rate-limit stores, the in-process database) never leak between files.
    isolate: true,
    // Booting PGlite and replaying the migrations takes a moment.
    hookTimeout: 30_000,
    testTimeout: 15_000,
  },
});
