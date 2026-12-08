import { defineConfig } from "vitest/config";

// Separate from vite.config.ts on purpose: that one starts `eve dev`, which unit tests don't need.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Each test file sets its own env vars; keep files isolated from each other.
    isolate: true,
  },
});
