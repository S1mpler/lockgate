import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { jsonSchema, type ToolExecutionOptions, tool } from "ai";
import { describe, expect, it } from "vitest";
import { type FromAiSdkToolsOptions, fromAiSdkTools } from "./from-ai-sdk-tools.js";

const imo = jsonSchema<{ imo: string }>(
  { type: "object", properties: { imo: { type: "string" } }, required: ["imo"] },
  {
    validate: (value) =>
      typeof (value as { imo?: unknown }).imo === "string"
        ? { success: true, value: value as { imo: string } }
        : { success: false, error: new Error("imo must be a string.") },
  },
);

const received: Array<ToolExecutionOptions<unknown>> = [];

const fleetTools = {
  "get-vessel": tool({
    description: "Get a vessel by its IMO number.",
    inputSchema: imo,
    outputSchema: jsonSchema<{ name: string }>({
      type: "object",
      properties: { name: { type: "string" } },
    }),
    inputExamples: [{ input: { imo: "9811000" } }],
    execute: async (input, options) => {
      received.push(options);
      return { name: `Vessel ${input.imo}` };
    },
  }),
  renameVessel: tool({
    description: "Rename a vessel.",
    inputSchema: imo,
    execute: async () => "renamed",
  }),
};

const silent: Pick<FromAiSdkToolsOptions, "onWarning"> = { onWarning: () => {} };

async function codeToolFor(options: Omit<FromAiSdkToolsOptions, "namespace"> = silent) {
  const registry = await createRegistry([
    fromAiSdkTools(fleetTools, { namespace: "fleet", ...options }),
  ]);
  return codeMode({ registry, executor: fakeExecutor(), policy: defaultPolicy() });
}

describe("fromAiSdkTools", () => {
  it("lets a script call an AI SDK tool the host declared as a read", async () => {
    const code = await codeToolFor({ ...silent, effects: { "get-vessel": "read" } });

    const result = await code.execute(
      { code: `return await codemode.fleet.getVessel({ imo: "9811000" });` },
      { context: { userId: "u-1" } },
    );

    expect(result).toMatchObject({ status: "completed", value: { name: "Vessel 9811000" } });
    expect(received.at(-1)).toMatchObject({ messages: [], context: { userId: "u-1" } });
    expect(received.at(-1)?.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it("shows the model the tool's description, schemas and examples", async () => {
    const code = await codeToolFor();

    expect(code.typings).toContain("Get a vessel by its IMO number.");
    expect(code.typings).toContain("imo: string");
    expect(code.typings).toContain("Promise<{");
    expect(code.typings).toContain("9811000");
  });

  it("asks a human before a tool nobody declared an effect for", async () => {
    const code = await codeToolFor();

    const result = await code.execute({
      code: `return await codemode.fleet.renameVessel({ imo: "1" });`,
    });

    expect(result).toMatchObject({
      status: "suspended",
      pending: { tool: "fleet.renameVessel", effects: "write", effectsSource: "assumed" },
    });
  });

  it("fails the call when the input does not fit the tool's schema", async () => {
    const code = await codeToolFor({ ...silent, effects: { "get-vessel": "read" } });

    const result = await code.execute({
      code: `return await codemode.fleet.getVessel({ imo: 7 });`,
    });

    expect(result).toMatchObject({ status: "failed" });
    expect(result.status === "failed" && result.error.message).toContain("imo must be a string.");
  });

  it("returns the last value of a tool that streams its progress", async () => {
    const registry = await createRegistry([
      fromAiSdkTools(
        {
          track: tool({
            description: "Track a vessel.",
            inputSchema: jsonSchema({ type: "object" }),
            async *execute() {
              yield "searching";
              yield "found";
            },
          }),
        },
        { namespace: "fleet", effects: { track: "read" } },
      ),
    ]);
    const code = codeMode({ registry, executor: fakeExecutor(), policy: defaultPolicy() });

    const result = await code.execute({ code: `return await codemode.fleet.track({});` });

    expect(result).toMatchObject({ status: "completed", value: "found" });
  });

  it("leaves out a tool the host cannot run and says why", async () => {
    const warnings: string[] = [];
    const source = fromAiSdkTools(
      {
        askUser: tool({
          description: "Ask the user.",
          inputSchema: jsonSchema({ type: "object" }),
          outputSchema: jsonSchema({ type: "string" }),
        }),
      },
      { namespace: "app", onWarning: (message) => warnings.push(message) },
    );

    await expect(source.load()).resolves.toEqual([]);
    expect(warnings).toEqual([
      'AI SDK tools "app": 1 tool was left out, because the host cannot run it: askUser (it has no execute function).',
    ]);
  });
});
