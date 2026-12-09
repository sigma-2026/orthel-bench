import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORTHEL_ROOT = path.resolve(__dirname, "../orthel");

export default defineConfig({
  resolve: {
    alias: {
      "@orthel/elk-compat": path.join(ORTHEL_ROOT, "packages/elk-compat/src/index.ts"),
      "@orthel/react-flow": path.join(ORTHEL_ROOT, "packages/react-flow/src/index.ts"),
      orthel: path.join(ORTHEL_ROOT, "packages/orthel/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 60_000,
    include: ["tests/**/*.test.ts"],
    reporters: ["verbose"],
    pool: "forks",
  },
});
