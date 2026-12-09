import { describe, expect, it } from "vitest";
import { type CliIo, main } from "./test-support/cli.js";
import { importingSources, typeErrorsOf } from "./test-support/type-errors.js";

const ADAPTERS = ["ai-sdk", "anthropic", "openai", "openai-agents", "langchain", "mcp-server"];

/** What `lockgate init --adapter` writes into a folder named after the adapter, without touching the disk. */
async function starterFilesFor(adapter: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const io: CliIo = {
    out: () => {},
    err: () => {},
    confirm: async () => false,
    readFile: async (path) => {
      throw new Error(`ENOENT: ${path}`);
    },
    writeFile: async (path, text) => {
      files[path] = text;
    },
    importModule: async () => ({}),
  };
  expect(await main(["init", `${adapter}/lockgate.config.ts`, "--adapter", adapter], io)).toBe(0);
  return files;
}

describe("the files of lockgate init", () => {
  it("type-check against the packages, for every adapter", { timeout: 120_000 }, async () => {
    const files: Record<string, string> = {};
    for (const adapter of ADAPTERS) {
      for (const [path, source] of Object.entries(await starterFilesFor(adapter))) {
        files[path] = importingSources(source, "..");
      }
    }

    expect(Object.keys(files)).toHaveLength(ADAPTERS.length * 2);
    expect(typeErrorsOf(files)).toEqual([]);
  });
});
