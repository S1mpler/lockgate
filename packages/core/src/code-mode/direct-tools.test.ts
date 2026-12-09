import { describe, expect, it, vi } from "vitest";
import { defineTool } from "../descriptor/define-tool.js";
import type { Effects, ToolDescriptor } from "../descriptor/descriptor.js";
import type { Executor } from "../executor/executor.js";
import type { JSONSchemaObject } from "../json.js";
import { defaultPolicy } from "../policy/default-policy.js";
import { createRegistry } from "../registry/registry.js";
import { objectSchema } from "../test-support/schema.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeModeOptions, type CodeResult, codeMode, type DirectTool } from "./code-mode.js";
import { modelValueOf } from "./model-value.js";
import { inputOf, resumeCall, startCall } from "./waiting-call.js";

const CUSTOMER_INPUT: JSONSchemaObject = {
  type: "object",
  properties: { customerId: { type: "string" } },
  required: ["customerId"],
};

const INVOICES: JSONSchemaObject = {
  type: "array",
  items: { type: "object", properties: { amount: { type: "number" } }, required: ["amount"] },
};

function tool(
  name: string,
  effects: Effects,
  invoke: (input: { customerId: string }) => unknown,
  output?: JSONSchemaObject,
): ToolDescriptor {
  const defined = defineTool({
    name,
    description: `Does ${name}.`,
    effects,
    input: objectSchema<{ customerId: string }>(CUSTOMER_INPUT),
    invoke,
  });
  return output ? { ...defined, output, outputSource: "declared" } : defined;
}

async function billing(overrides: Partial<CodeModeOptions> = {}) {
  const listInvoices = vi.fn(({ customerId }: { customerId: string }) =>
    customerId === "acme" ? [{ amount: 7_000 }] : [],
  );
  const sendReminder = vi.fn(({ customerId }: { customerId: string }) => ({ sentTo: customerId }));
  const sandbox = vi.fn(unsafeInProcessExecutor().run);
  const executor: Executor = { ...unsafeInProcessExecutor(), run: sandbox };
  const code = codeMode({
    registry: await createRegistry([
      tool("billing.listInvoices", "read", listInvoices, INVOICES),
      tool("billing.sendReminder", "write", sendReminder),
      tool("crm.getCustomer", "read", () => ({ name: "Acme" })),
    ]),
    executor,
    policy: defaultPolicy(),
    direct: ["billing"],
    ...overrides,
  });
  return { code, listInvoices, sendReminder, sandbox };
}

function directTool(code: { direct: readonly DirectTool[] }, name: string): DirectTool {
  const found = code.direct.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`No direct tool ${name}.`);
  return found;
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

describe("the tools the model may call directly", () => {
  it("are the selected tools, under names a model provider accepts", async () => {
    const { code } = await billing();

    expect(
      code.direct.map(({ name, tool, description, inputSchema }) => ({
        name,
        tool,
        description,
        inputSchema,
      })),
    ).toEqual([
      {
        name: "billing_listInvoices",
        tool: "billing.listInvoices",
        description: "Does billing.listInvoices.",
        inputSchema: CUSTOMER_INPUT,
      },
      {
        name: "billing_sendReminder",
        tool: "billing.sendReminder",
        description: "Does billing.sendReminder.",
        inputSchema: CUSTOMER_INPUT,
      },
    ]);
  });

  it.each([
    ["every tool", "all" as const, 3],
    ["tools by name", ["crm.getCustomer"], 1],
    ["the tools a function picks", (candidate: ToolDescriptor) => candidate.effects === "read", 2],
  ])("can be %s", async (_name, direct, count) => {
    const { code } = await billing({ direct });

    expect(code.direct).toHaveLength(count);
  });

  it("are none unless the host asks for them", async () => {
    const code = codeMode({
      registry: await createRegistry([tool("billing.listInvoices", "read", () => [])]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
    });

    expect(code.direct).toEqual([]);
    expect(code.description).not.toContain("directly");
  });

  it("follow the registry when it grows", async () => {
    const registry = await createRegistry([tool("billing.listInvoices", "read", () => [])]);
    const code = codeMode({
      registry,
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
    });

    await registry.add(tool("billing.getBalance", "read", () => 0));

    expect(code.direct.map((direct) => direct.name)).toContain("billing_getBalance");
  });

  it("refuse a name the registry does not have", async () => {
    const { code } = await billing({ direct: ["billing", "shipping"] });

    expect(() => code.direct).toThrow(
      '"direct" names "shipping", and the registry has no tool or namespace of that name.',
    );
  });

  it("refuse two tools the model would call by the same name", async () => {
    const code = codeMode({
      registry: await createRegistry([
        tool("billing.list_invoices", "read", () => []),
        tool("billing_list.invoices", "read", () => []),
      ]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
    });

    expect(() => code.direct).toThrow(/would call it "billing_list_invoices", the same as/);
  });
});

describe("a direct call", () => {
  it("returns the tool's output without starting the sandbox", async () => {
    const { code, listInvoices, sandbox } = await billing();

    const result = await directTool(code, "billing_listInvoices").run({ customerId: "acme" });

    assertStatus(result, "completed");
    expect(result.value).toEqual([{ amount: 7_000 }]);
    expect(listInvoices).toHaveBeenCalledTimes(1);
    expect(sandbox).not.toHaveBeenCalled();
  });

  it("is recorded like a run of the script that makes the same call", async () => {
    const { code } = await billing();

    const result = await directTool(code, "billing_listInvoices").run({ customerId: "acme" });

    expect(result.journal.events.map((event) => event.type)).toEqual([
      "run.started",
      "tool.requested",
      "policy.decided",
      "tool.completed",
      "run.completed",
    ]);
    expect(result.journal.events[0]).toMatchObject({
      executor: "direct",
      capabilities: { isolation: "none" },
      code: 'return await codemode.billing.listInvoices({"customerId":"acme"});',
    });
    expect(result.journal.events[2]).toMatchObject({
      decision: { kind: "allow", rule: "allow-read" },
    });
  });

  it("gives the model the denial of the policy and does not invoke the tool", async () => {
    const sendReminder = vi.fn();
    const code = codeMode({
      registry: await createRegistry([tool("billing.sendReminder", "destructive", sendReminder)]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
    });

    const result = await directTool(code, "billing_sendReminder").run({ customerId: "acme" });

    assertStatus(result, "failed");
    expect(result.error.message).toMatch(/^Denied by policy rule "deny-destructive"/);
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("gives the model the tool's own error for input that does not fit", async () => {
    const { code, listInvoices } = await billing();

    const result = await directTool(code, "billing_listInvoices").run("acme");

    assertStatus(result, "failed");
    expect(result.error.message).toBe("Invalid input: Expected an object.");
    expect(listInvoices).not.toHaveBeenCalled();
  });

  it("sends the model to the code tool when the result is too large to return whole", async () => {
    const { code } = await billing({ limits: { maxOutputBytes: 10 } });

    const result = await directTool(code, "billing_listInvoices").run({ customerId: "acme" });

    assertStatus(result, "failed");
    expect(result.error.message).toBe(
      "billing.listInvoices ran and returned 17 bytes, and a direct call may return 10. Use the code tool for this: call codemode.billing.listInvoices there and return only the part you need.",
    );
  });

  it("fails when the tool takes longer than the time limit", async () => {
    const slow = () => new Promise((resolve) => setTimeout(resolve, 30, "late"));
    const code = codeMode({
      registry: await createRegistry([tool("billing.slow", "read", slow)]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
      limits: { timeoutMs: 5 },
    });

    const result = await directTool(code, "billing_slow").run({ customerId: "acme" });

    assertStatus(result, "failed");
    expect(result.error.message).toBe("billing.slow did not finish within the time limit of 5 ms.");
  });
});

describe("a direct call that needs a person", () => {
  it("waits with the policy's question, and runs the tool once when allowed", async () => {
    const { code, sendReminder, sandbox } = await billing();
    const reminder = directTool(code, "billing_sendReminder");

    const suspended = await reminder.run({ customerId: "acme" });

    assertStatus(suspended, "suspended");
    expect(suspended.pending).toMatchObject({
      tool: "billing.sendReminder",
      input: { customerId: "acme" },
      prompt: "Allow billing.sendReminder to make changes?",
    });
    expect(sendReminder).not.toHaveBeenCalled();

    const result = await reminder.resume(suspended.journal, { kind: "allow" });

    assertStatus(result, "completed");
    expect(result.value).toEqual({ sentTo: "acme" });
    expect(sendReminder).toHaveBeenCalledTimes(1);
    expect(sandbox).not.toHaveBeenCalled();
  });

  it("resumes from storage through the code tool of another process", async () => {
    const first = await billing();
    const later = await billing();
    const step = await startCall(directTool(first.code, "billing_sendReminder"), "toolu_1", {
      customerId: "acme",
    });
    if (step.status !== "waiting") throw new Error("Expected the call to wait.");
    const stored = JSON.parse(JSON.stringify(step.waiting));

    expect(inputOf(stored)).toEqual({ customerId: "acme" });

    const done = await resumeCall(later.code, stored, { kind: "deny", reason: "Not today." });

    expect(done).toMatchObject({
      status: "done",
      run: { status: "failed", error: { message: expect.stringContaining("Not today.") } },
    });
    expect(later.sendReminder).not.toHaveBeenCalled();
  });
});

describe("the code tool's prompt, with direct tools", () => {
  it("tells the model when to call a tool directly and when to write code", async () => {
    const { code } = await billing();

    expect(code.description).toContain(
      "Some tools you can also call directly. Do that for one call whose whole result you want.",
    );
  });

  it("does not repeat what the direct tool's own definition says", async () => {
    const { code } = await billing();

    expect(code.typings).toContain(
      [
        "    /** The tool billing_listInvoices, with the same input. */",
        "    listInvoices(input): Promise<{",
        "      amount: number;",
        "    }[]>;",
      ].join("\n"),
    );
    expect(code.typings).not.toContain("Does billing.listInvoices.");
    expect(code.typings).toContain("Does crm.getCustomer.");
  });

  it("shows the direct tools in search mode, so a script on them needs no search", async () => {
    const { code } = await billing({ api: "search" });

    expect(code.description).toContain("Only those you can call directly are shown here.");
    expect(code.typings).toContain("searchTools(input: {");
    expect(code.typings).toContain("listInvoices(input): Promise<{");
    expect(code.typings).not.toContain("getCustomer");
  });

  it("still type-checks a script against the full types of a direct tool", async () => {
    const { code } = await billing();

    const result = await code.execute({
      code: `return (await codemode.billing.listInvoices({ customerId: "acme" })).length;`,
    });

    assertStatus(result, "completed");
    expect(result.value).toBe(1);
  });
});

describe("the code tool, called with the model's input", () => {
  it("runs the script of the input", async () => {
    const { code } = await billing();

    const result = await code.run({ code: "return 1 + 1;" });

    assertStatus(result, "completed");
    expect(result.value).toBe(2);
  });

  it("fails, and says what is missing, for an input without code", async () => {
    const { code } = await billing();

    const result = await code.run({ script: "return 1;" });

    assertStatus(result, "failed");
    expect(result.error.message).toBe('The input needs a "code" string.');
    expect(result.journal.events.map((event) => event.type)).toEqual(["run.failed"]);
  });
});

describe("what the model reads of a direct call", () => {
  async function summarized(overrides: Partial<CodeModeOptions> = {}) {
    const toModel = vi.fn((output: unknown, input: unknown) => ({
      count: (output as unknown[]).length,
      for: (input as { customerId: string }).customerId,
    }));
    const listInvoices: ToolDescriptor = {
      ...tool(
        "billing.listInvoices",
        "read",
        () => [{ amount: 7_000 }, { amount: 1_200 }],
        INVOICES,
      ),
      toModel,
    };
    const code = codeMode({
      registry: await createRegistry([listInvoices]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
      ...overrides,
    });
    return { code, toModel, direct: directTool(code, "billing_listInvoices") };
  }

  it("has a limit of its own, apart from what a script may return", async () => {
    const { code } = await billing({ limits: { maxOutputBytes: 10, maxDirectOutputBytes: 100 } });

    const direct = await directTool(code, "billing_listInvoices").run({ customerId: "acme" });
    const script = await code.execute({
      code: `return await codemode.billing.listInvoices({ customerId: "acme" });`,
    });

    expect(direct).toMatchObject({ status: "completed", value: [{ amount: 7_000 }] });
    expect(script).toMatchObject({ status: "failed" });
  });

  it("is the tool's toModel of the output, while the host gets the whole output", async () => {
    const { direct } = await summarized();

    const run = await direct.run({ customerId: "acme" });

    assertStatus(run, "completed");
    expect(run.value).toEqual([{ amount: 7_000 }, { amount: 1_200 }]);
    expect(run.modelValue).toEqual({ count: 2, for: "acme" });
    expect(modelValueOf(run)).toEqual({ count: 2, for: "acme" });
    expect(run.journal.events.at(-1)).toMatchObject({
      type: "run.completed",
      modelValue: { count: 2, for: "acme" },
    });
  });

  it("is limited as the model reads it, so a large output with a short summary passes", async () => {
    const { direct } = await summarized({ limits: { maxDirectOutputBytes: 30 } });

    const run = await direct.run({ customerId: "acme" });

    expect(run.status).toBe("completed");
  });

  it("can be asked for again from the value and the input", async () => {
    const { direct } = await summarized();

    expect(await direct.forModel([{ amount: 1 }], { customerId: "acme" })).toEqual({
      count: 1,
      for: "acme",
    });
  });

  it("is the value itself for a tool without toModel, and for a script", async () => {
    const { code } = await billing();

    const run = await directTool(code, "billing_listInvoices").run({ customerId: "acme" });
    const fromScript = await code.execute({ code: "return 1;" });

    assertStatus(run, "completed");
    assertStatus(fromScript, "completed");
    expect(run.modelValue).toBeUndefined();
    expect(modelValueOf(run)).toEqual([{ amount: 7_000 }]);
    expect(modelValueOf(fromScript)).toBe(1);
    expect(await directTool(code, "billing_listInvoices").forModel(5, {})).toBe(5);
  });

  it("gives a script the whole output, not the summary", async () => {
    const { code, toModel } = await summarized();

    const run = await code.execute({
      code: `return await codemode.billing.listInvoices({ customerId: "acme" });`,
    });

    expect(run).toMatchObject({
      status: "completed",
      value: [{ amount: 7_000 }, { amount: 1_200 }],
    });
    expect(toModel).not.toHaveBeenCalled();
  });

  it("fails the call when toModel throws, and says so", async () => {
    const { code } = await summarized();
    const broken: ToolDescriptor = {
      ...tool("crm.getCustomer", "read", () => "Acme"),
      toModel: () => {
        throw new Error("no summary");
      },
    };
    const withBroken = codeMode({
      registry: await createRegistry([broken]),
      executor: unsafeInProcessExecutor(),
      policy: defaultPolicy(),
      direct: "all",
    });

    const run = await directTool(withBroken, "crm_getCustomer").run({ customerId: "acme" });

    expect(code.direct).toHaveLength(1);
    expect(run).toMatchObject({
      status: "failed",
      error: { message: "The tool ran, but its toModel failed: no summary" },
    });
  });
});
