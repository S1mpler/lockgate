import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["lockgate-source"],
  },
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: { name: "packages", include: ["packages/*/src/**/*.test.ts"] },
      },
      {
        // The AI SDK adapter supports both major versions its peer range names.
        // "ai-6" is AI SDK 6, a dev dependency of the adapter under that name.
        extends: true,
        resolve: { alias: [{ find: /^ai(\/.*)?$/, replacement: "ai-6$1" }] },
        test: { name: "ai-sdk-6", include: ["packages/adapter-ai-sdk/src/**/*.test.ts"] },
      },
    ],
  },
});
