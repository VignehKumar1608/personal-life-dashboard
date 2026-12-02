import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // One shared test database: run files one at a time.
    fileParallelism: false,
    globalSetup: ["./test/global-setup.ts"],
    testTimeout: 20_000,
  },
});
