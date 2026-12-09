import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { type ToolRunnableConfig, tool } from "@langchain/core/tools";
import { describe, expect, it } from "vitest";
import { type FromLangChainToolsOptions, fromLangChainTools } from "./from-langchain-tools.js";

const imo = {
  type: "object",
  properties: { imo: { type: "string" } },
  required: ["imo"],
} as const;

const configs: ToolRunnableConfig[] = [];

const fleetTools = [
  tool(
    async (input: { imo: string }, config: ToolRunnableConfig) => {
      configs.push(config);
      return { name: `Vessel ${input.imo}` };
    },
    { name: "get-vessel", description: "Get a vessel by its IMO number.", schema: imo },
  ),
  tool(async () => "renamed", {
    name: "renameVessel",
    description: "Rename a vessel.",
    schema: imo,
  }),
];

const silent = { onWarning: () => {} };

async function codeToolFor(options: Omit<FromLangChainToolsOptions, "namespace"> = silent) {
  const registry = await createRegistry([
    fromLangChainTools(fleetTools, { namespace: "fleet", ...options }),
  ]);
  return codeMode({ registry, executor: fakeExecutor(), policy: defaultPolicy() });
}

describe("fromLangChainTools", () => {
  it("lets a script call a LangChain tool the host declared as a read", async () => {
    const code = await codeToolFor({ ...silent, effects: { "get-vessel": "read" } });

    const result = await code.execute(
      { code: `return await codemode.fleet.getVessel({ imo: "9811000" });` },
      { context: { userId: "u-1" } },
    );

    expect(result).toMatchObject({ status: "completed", value: { name: "Vessel 9811000" } });
    expect(configs.at(-1)?.context).toEqual({ userId: "u-1" });
    expect(configs.at(-1)?.signal).toBeInstanceOf(AbortSignal);
  });

  it("shows the model the tool's description and input type", async () => {
    const code = await codeToolFor();

    expect(code.typings).toContain("Get a vessel by its IMO number.");
    expect(code.typings).toContain("imo: string");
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

    expect(result.status).toBe("failed");
  });

  it("warns about tools that count as a write", async () => {
    const warnings: string[] = [];
    await codeToolFor({
      effects: { "get-vessel": "read" },
      onWarning: (message) => warnings.push(message),
    });

    expect(warnings).toEqual([
      'LangChain tools "fleet": 1 of 2 tools have no declared effect and count as "write", so the default policy asks a human before each: renameVessel. Declare them in "effects".',
    ]);
  });
});
