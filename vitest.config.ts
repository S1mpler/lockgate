import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["lockgate-source"],
  },
  test: {
    include: ["packages/*/src/**/*.test.ts"],
    passWithNoTests: true,
  },
});
