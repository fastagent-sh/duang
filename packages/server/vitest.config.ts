import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    // Every file makes its own database, and all of them start together; on a busy machine that and
    // the first request of a test take longer than the 5 s and 10 s that Vitest allows.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
