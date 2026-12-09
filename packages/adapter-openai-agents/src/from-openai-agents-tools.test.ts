import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { type RunContext, tool, webSearchTool } from "@openai/agents";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  type FromOpenAIAgentsToolsOptions,
  fromOpenAIAgentsTools,
} from "./from-openai-agents-tools.js";

const contexts: unknown[] = [];

const fleetTools = [
  tool({
    name: "get_vessel",
    description: "Get a vessel by its IMO number.",
    parameters: z.object({ imo: z.string() }),
    execute: async ({ imo }, runContext?: RunContext<unknown>) => {
      contexts.push(runContext?.context);
      return { name: `Vessel ${imo}` };
    },
  }),
  tool({
    name: "renameVessel",
    description: "Rename a vessel.",
    parameters: z.object({ imo: z.string() }),
    needsApproval: true,
    execute: async () => "renamed",
  }),
  tool({
    name: "sink",
    description: "Always fails.",
    parameters: z.object({}),
    errorFunction: null,
    execute: async () => {
      throw new Error("The vessel is in port.");
    },
  }),
];

const silent = { onWarning: () => {} };

async function codeToolFor(options: Omit<FromOpenAIAgentsToolsOptions, "namespace"> = silent) {
  const registry = await createRegistry([
    fromOpenAIAgentsTools(fleetTools, { namespace: "fleet", ...options }),
  ]);
  return codeMode({ registry, executor: fakeExecutor(), policy: defaultPolicy() });
}

describe("fromOpenAIAgentsTools", () => {
  it("lets a script call a function tool the host declared as a read", async () => {
    const code = await codeToolFor({ ...silent, effects: { get_vessel: "read" } });

    const result = await code.execute(
      { code: `return await codemode.fleet.get_vessel({ imo: "9811000" });` },
      { context: { userId: "u-1" } },
    );

    expect(result).toMatchObject({ status: "completed", value: { name: "Vessel 9811000" } });
    expect(contexts.at(-1)).toEqual({ userId: "u-1" });
  });

  it("shows the model the tool's description and input type", async () => {
    const code = await codeToolFor();

    expect(code.typings).toContain("Get a vessel by its IMO number.");
    expect(code.typings).toContain("imo: string");
  });

  it("sends a tool nobody declared an effect for through lockgate's policy", async () => {
    const code = await codeToolFor();

    const result = await code.execute({
      code: `return await codemode.fleet.renameVessel({ imo: "1" });`,
    });

    expect(result).toMatchObject({
      status: "suspended",
      pending: { tool: "fleet.renameVessel", effects: "write", effectsSource: "assumed" },
    });
  });

  it("fails the call when a tool made without an error function throws", async () => {
    const code = await codeToolFor({ ...silent, effects: { sink: "read" } });

    const result = await code.execute({ code: `return await codemode.fleet.sink({});` });

    expect(result.status === "failed" && result.error.message).toContain("The vessel is in port.");
  });

  it("leaves out a tool that is not a function and says why", async () => {
    const warnings: string[] = [];
    const source = fromOpenAIAgentsTools([webSearchTool()], {
      namespace: "app",
      onWarning: (message) => warnings.push(message),
    });

    await expect(source.load()).resolves.toEqual([]);
    expect(warnings).toEqual([
      'OpenAI Agents tools "app": 1 tool was left out, because the host cannot run it: web_search (it is a hosted_tool tool, not a function).',
    ]);
  });
});
