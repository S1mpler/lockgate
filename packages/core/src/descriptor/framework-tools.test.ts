import { describe, expect, it } from "vitest";
import { createRegistry } from "../registry/registry.js";
import type { CallContext } from "./descriptor.js";
import { type FrameworkTool, frameworkTools } from "./framework-tools.js";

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

function loading(find: Parameters<typeof frameworkTools>[1], effects = {}) {
  const warnings: string[] = [];
  const source = frameworkTools("Test", find, {
    namespace: "fleet",
    effects,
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
    const { source, warnings } = loading(() => ({ tools: [getVessel] }), { "get-vessel": "read" });

    const [tool] = await source.load();

    expect(tool).toMatchObject({ effects: "read", effectsSource: "declared" });
    expect(tool?.outputSource).toBe("declared");
    expect(warnings).toEqual([]);
  });

  it("counts a tool with no declared effect as a write and says so", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel, renameVessel] }), {
      "get-vessel": "read",
    });

    const tools = await source.load();

    expect(tools[1]).toMatchObject({ effects: "write", effectsSource: "assumed" });
    expect(warnings).toEqual([
      'Test tools "fleet": 1 of 2 tools have no declared effect and count as "write", so the default policy asks a human before each: renameVessel. Declare them in "effects".',
    ]);
  });

  it("warns about an effect for a tool that is not there", async () => {
    const { source, warnings } = loading(() => ({ tools: [getVessel] }), {
      "get-vessel": "read",
      getVessle: "read",
    });

    await source.load();

    expect(warnings).toEqual([
      'Test tools "fleet": "effects" names tools that are not there: getVessle. The tools are: get-vessel.',
    ]);
  });

  it("says which tools were left out and why", async () => {
    const { source, warnings } = loading(
      () => ({
        tools: [getVessel],
        skipped: [{ name: "webSearch", reason: "the model's provider runs it" }],
      }),
      { "get-vessel": "read" },
    );

    await expect(source.load()).resolves.toHaveLength(1);
    expect(warnings).toEqual([
      'Test tools "fleet": 1 tool was left out, because the host cannot run it: webSearch (the model\'s provider runs it).',
    ]);
  });
});
