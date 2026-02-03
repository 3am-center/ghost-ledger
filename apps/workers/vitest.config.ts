import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      reporter: ["text", "json", "lcov"],
    },
  },
  resolve: {
    alias: {
      "@ghost-ledger/core": resolve(
        __dirname,
        "../../packages/core/src/index.ts",
      ),
      "@ghost-ledger/messaging": resolve(
        __dirname,
        "../../packages/messaging/src/index.ts",
      ),
    },
  },
});
