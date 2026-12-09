import { describe, expect, it } from "vitest";
import { createRegistry } from "../registry/registry.js";
import type { CallContext } from "./descriptor.js";
import {
  type FrameworkTool,
  type FrameworkToolsOptions,
  frameworkTools,
} from "./framework-tools.js";

const ctx: CallContext = {
  runId: "run",
  callId: "call-1",
  idempotencyKey: "run/call-1",
  signal: new AbortController().signal,
  context: undefined,
};

const getVessel: FrameworkTool = {
  name: "get-vessel",
  description: "Get a vessel.",
  input: { type: "object", properties: { imo: { type: "string" } } },
  output: { type: "object", properties: { name: { type: "string" } } },
  invoke: async () => ({ name: "Ever Given" }),
};

const renameVessel: FrameworkTool = {
  name: "renameVessel",
  description: "Rename a vessel.",
  input: { type: "object" },
  invoke: async () => "renamed",
};

function loading(
  find: Parameters<typeof frameworkTools>[1],
  options: Omit<FrameworkToolsOptions, "namespace" | "onWarning"> = {},
) {
  const warnings: string[] = [];
  const source = frameworkTools("Test", find, {
    namespace: "fleet",
    ...options,
    onWarning: (message) => warnings.push(message),
  });
  return { source, warnings };
}

describe("frameworkTools", () => {
  it("names each tool under the namespace as a script can call it", async () => {
    const { source } = loading(() => ({ tools: [getVessel, renameVessel] }));

    const registry = await createRegistry([source]);

    expect(registry.list().map((tool) => tool.name)).toEqual([
      "fleet.getVessel",
      "fleet.renameVessel",
    ]);
    await expect(registry.get("fleet.getVessel")?.invoke({}, ctx)).resolves.toEqual({
      name: "Ever Given",
    });
  });

  it("gives a tool the effect the host declared, by the framework's name", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel] }), { reads: ["get-vessel"] });

    const [tool] = await source.load();

    expect(tool).toMatchObject({ effects: "read", effectsSource: "declared" });
    expect(tool?.outputSource).toBe("declared");
    expect(warnings).toEqual([]);
  });

  it("counts a tool with no declared effect as a write and says so", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel, renameVessel] }), {
      reads: ["get-vessel"],
    });

    const tools = await source.load();

    expect(tools[1]).toMatchObject({ effects: "write", effectsSource: "assumed" });
    expect(warnings).toEqual([
      'Test tools "fleet": 1 of 2 tools have no declared effect and count as "write", so the default rules ask a human before each: renameVessel. Name the ones that only read in "reads".',
    ]);
  });

  it("gives a tool named in destructive that effect, also when reads names it too", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel, renameVessel] }), {
      reads: ["get-vessel", "renameVessel"],
      destructive: ["renameVessel"],
    });

    const tools = await source.load();

    expect(tools.map((tool) => [tool.effects, tool.effectsSource])).toEqual([
      ["read", "declared"],
      ["destructive", "declared"],
    ]);
    expect(warnings).toEqual([]);
  });

  it("warns about a name in the options for a tool that is not there, and says which option", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel] }), {
      reads: ["get-vessel", "getVessle"],
      destructive: ["scrapVessel"],
      direct: ["get_vessel"],
      alsoKnownAs: { vessel: "get_vessel" },
    });

    await source.load();

    expect(warnings).toEqual([
      'Test tools "fleet": the options name tools that are not there: getVessle (in "reads"), scrapVessel (in "destructive"), get_vessel (in "direct"), vessel (in "alsoKnownAs"). The tools are: get-vessel.',
    ]);
  });

  it("lets the model call every tool directly, or the ones named, or none", async () => {
    const directOf = async (direct?: FrameworkToolsOptions["direct"]) => {
      const { source } = loading(() => ({ tools: [getVessel, renameVessel] }), {
        ...(direct !== undefined && { direct }),
      });
      return (await source.load()).map((tool) => tool.direct);
    };

    expect(await directOf(true)).toEqual([true, true]);
    expect(await directOf(["get-vessel"])).toEqual([true, undefined]);
    expect(await directOf(false)).toEqual([undefined, undefined]);
    expect(await directOf()).toEqual([undefined, undefined]);
  });

  it("gives a tool the name the model has for it elsewhere, by the framework's name", async () => {
    const { source } = loading(() => ({ tools: [getVessel, renameVessel] }), {
      alsoKnownAs: { "get-vessel": "get_vessel" },
    });

    const tools = await source.load();

    expect(tools.map((tool) => tool.alsoKnownAs)).toEqual(["get_vessel", undefined]);
  });

  it("lets a script leave out nulls for every tool, when asked", async () => {
    const asked = loading(() => ({ tools: [getVessel, renameVessel] }), { nullMeansUnused: true });
    const notAsked = loading(() => ({ tools: [getVessel] }));

    expect((await asked.source.load()).map((tool) => tool.nullMeansUnused)).toEqual([true, true]);
    expect((await notAsked.source.load())[0]).not.toHaveProperty("nullMeansUnused");
  });

  it("says which tools were left out and why", async () => {
    const { source, warnings } = loading(
      () => ({
        tools: [getVessel],
        skipped: [{ name: "webSearch", reason: "the model's provider runs it" }],
      }),
      { reads: ["get-vessel"] },
    );

    await expect(source.load()).resolves.toHaveLength(1);
    expect(warnings).toEqual([
      'Test tools "fleet": 1 tool was left out, because the host cannot run it: webSearch (the model\'s provider runs it).',
    ]);
  });
});
