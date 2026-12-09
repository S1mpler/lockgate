import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { jsonSchema, type ToolExecutionOptions, tool } from "ai";
import { describe, expect, it } from "vitest";
import { z as zod3 } from "zod-3";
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

describe("fromAiSdkTools with tools built for each run", () => {
  interface Session {
    tenant: string;
  }

  function toolsFor(session: Session) {
    return {
      whoAmI: tool({
        description: "Names the tenant of the request.",
        inputSchema: jsonSchema<Record<string, never>>({ type: "object" }),
        execute: async () => session.tenant,
      }),
    };
  }

  async function codeToolOf(build: (session: Session) => ReturnType<typeof toolsFor>) {
    const source = fromAiSdkTools(build, {
      namespace: "app",
      effects: { whoAmI: "read" },
      ...silent,
    });
    const registry = await createRegistry([source]);
    return codeMode<Session>({ registry, executor: fakeExecutor(), policy: defaultPolicy() });
  }

  it("executes the tool built with the context of the run", async () => {
    const code = await codeToolOf(toolsFor);
    const script = { code: "return await codemode.app.whoAmI();" };

    const acme = await code.execute(script, { context: { tenant: "acme" } });
    const globex = await code.execute(script, { context: { tenant: "globex" } });

    expect(acme).toMatchObject({ status: "completed", value: "acme" });
    expect(globex).toMatchObject({ status: "completed", value: "globex" });
  });

  it("builds the tools once for the calls of one run", async () => {
    let built = 0;
    const code = await codeToolOf((session) => {
      built++;
      return toolsFor(session);
    });
    const afterLoading = built;

    await code.execute(
      { code: "await codemode.app.whoAmI(); return await codemode.app.whoAmI();" },
      { context: { tenant: "acme" } },
    );

    expect(built - afterLoading).toBe(1);
  });

  it("says why the function cannot read the context while the tools load", async () => {
    const eager = (session: Session) => {
      const tenant = session.tenant;
      return toolsFor({ tenant });
    };

    await expect(codeToolOf(eager)).rejects.toThrow(
      'The function given to fromAiSdkTools read "tenant" of the host context while the tools loaded. No run exists then, so there is no context. Read the context inside each tool\'s execute.',
    );
  });
});

describe("fromAiSdkTools with a tool that has toModelOutput", () => {
  it("keeps it as what the model reads when it calls the tool directly", async () => {
    const tools = {
      listVessels: tool({
        description: "Lists the vessels.",
        inputSchema: jsonSchema<Record<string, never>>({ type: "object" }),
        execute: async () => ["Ever Given", "Emma"],
        toModelOutput: ({ output }) => ({
          type: "text",
          value: `${(output as string[]).length} vessels`,
        }),
      }),
    };
    const registry = await createRegistry([
      fromAiSdkTools(tools, { namespace: "fleet", effects: { listVessels: "read" }, ...silent }),
    ]);
    const code = codeMode({
      registry,
      executor: fakeExecutor(),
      policy: defaultPolicy(),
      direct: "all",
    });

    const run = await code.direct[0]?.run({});

    expect(run).toMatchObject({
      status: "completed",
      value: ["Ever Given", "Emma"],
      modelValue: "2 vessels",
    });
  });
});

describe("fromAiSdkTools with zod 3 schemas", () => {
  it("reads the JSON Schema and validates the input, which zod 3 cannot give defineTool", async () => {
    const tools = {
      getVessel: tool({
        description: "Get a vessel by its IMO number.",
        inputSchema: zod3.object({ imo: zod3.string().describe("Seven digits.") }),
        execute: async ({ imo: number }) => `Vessel ${number}`,
      }),
    };
    const registry = await createRegistry([
      fromAiSdkTools(tools, { namespace: "fleet", effects: { getVessel: "read" }, ...silent }),
    ]);
    const code = codeMode({ registry, executor: fakeExecutor(), policy: defaultPolicy() });

    const found = await code.execute({
      code: `return await codemode.fleet.getVessel({ imo: "9811000" });`,
    });
    const refused = await code.execute({ code: "return await codemode.fleet.getVessel({});" });

    expect(code.typings).toContain("/** Seven digits. */\n      imo: string;");
    expect(found).toMatchObject({ status: "completed", value: "Vessel 9811000" });
    expect(refused).toMatchObject({ status: "failed" });
  });
});
