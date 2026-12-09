import { describe, expect, it, vi } from "vitest";
import type { Compiler } from "../compiler/compiler.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import type { JSONSchemaObject } from "../json.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeModeOptions, codeMode } from "./code-mode.js";

const STRICT_INPUT: JSONSchemaObject = {
  type: "object",
  properties: {
    port: { type: "string" },
    size: { anyOf: [{ enum: ["supramax", "panamax"] }, { type: "null" }] },
    limit: { type: ["integer", "null"] },
  },
  required: ["port", "size", "limit"],
  additionalProperties: false,
};

async function positions(
  facts: Pick<ToolDescriptor, "alsoKnownAs" | "nullMeansUnused"> = {},
  overrides: Partial<CodeModeOptions> = {},
) {
  const search = vi.fn(async (_input: unknown) => 3);
  const searchPositions: ToolDescriptor = {
    name: "searchPositions",
    description: "Finds open positions.",
    input: STRICT_INPUT,
    output: { type: "number" },
    effects: "read",
    effectsSource: "declared",
    invoke: search,
    ...facts,
  };
  const code = codeMode({
    registry: await createRegistry([searchPositions]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
    ...overrides,
  });
  return { code, search };
}

function recordingCompiler(checkedTypings?: Compiler["checkedTypings"]) {
  const seen: string[] = [];
  const compiler: Compiler = {
    language: "typescript",
    ...(checkedTypings && { checkedTypings }),
    async compile(javascript, typings) {
      seen.push(typings);
      return { status: "ok", javascript };
    },
  };
  return { compiler, seen };
}

describe("alsoKnownAs", () => {
  it("leaves the input of a tool the model has elsewhere out of the prompt", async () => {
    const { code } = await positions({ alsoKnownAs: "search_positions" });

    expect(code.typings).toBe(`declare const codemode: {
  /** The tool search_positions, with the same input. */
  searchPositions(input): Promise<number>;
};
`);
  });

  it("still checks a script against the whole input", async () => {
    const { compiler, seen } = recordingCompiler();
    const { code } = await positions({ alsoKnownAs: "search_positions" }, { compiler });

    await code.execute({ code: "return 1;" });

    expect(seen[0]).toContain("port: string;");
  });
});

describe("nullMeansUnused", () => {
  it("lets a script name only the properties it uses, and gives the tool null for the rest", async () => {
    const { code, search } = await positions({ nullMeansUnused: true });

    const run = await code.execute({
      code: `return await codemode.searchPositions({ port: "Rotterdam" });`,
    });

    expect(run).toMatchObject({ status: "completed", value: 3 });
    expect(search.mock.calls[0]?.[0]).toEqual({ port: "Rotterdam", size: null, limit: null });
  });

  it("shows the policy and the journal the input with the nulls", async () => {
    const { code } = await positions({ nullMeansUnused: true });

    const run = await code.execute({
      code: `return await codemode.searchPositions({ port: "Rotterdam" });`,
    });

    expect(run.journal.events).toContainEqual(
      expect.objectContaining({
        type: "tool.requested",
        input: { port: "Rotterdam", size: null, limit: null },
      }),
    );
  });

  it("types those properties as optional for the model and for the check", async () => {
    const { compiler, seen } = recordingCompiler();
    const { code } = await positions({ nullMeansUnused: true }, { compiler });

    await code.execute({ code: "return 1;" });

    expect(code.typings).toContain("limit?: number | null;");
    expect(seen[0]).toContain("limit?: number | null;");
  });

  it("passes the input as the script gave it when the option is off", async () => {
    const { code, search } = await positions();

    await code.execute({ code: `return await codemode.searchPositions({ port: "Rotterdam" });` });

    expect(search.mock.calls[0]?.[0]).toEqual({ port: "Rotterdam" });
    expect(code.typings).toContain("limit: number | null;");
  });
});

describe("the typings a script is checked against", () => {
  it("let a string enum take any string when the compiler asks for it, and only there", async () => {
    const { compiler, seen } = recordingCompiler({ openEnums: true });
    const { code } = await positions({}, { compiler });

    await code.execute({ code: "return 1;" });

    expect(seen[0]).toContain(`size: ("supramax" | "panamax" | (string & {})) | null;`);
    expect(code.typings).toContain(`size: ("supramax" | "panamax") | null;`);
  });
});
