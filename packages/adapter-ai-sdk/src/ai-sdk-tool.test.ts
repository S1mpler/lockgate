import {
  type Answer,
  type CodeResult,
  type CodeTool,
  codeMode,
  createRegistry,
  defaultRules,
  type Journal,
  type Json,
  type PendingCall,
  type RunOptions,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import type { Tool } from "ai";
import { describe, expect, expectTypeOf, it } from "vitest";
import { type AiSdkCall, type AiSdkToolOptions, aiSdkTools } from "./ai-sdk-tool.js";
import { runDetails } from "./output-shape.js";

const journal: Journal = { formatVersion: 1, runId: "run-1", events: [] };

const deleteCustomer: PendingCall = {
  callId: "call-1",
  tool: "crm.deleteCustomer",
  input: { id: "acme" },
  effects: "destructive",
  effectsSource: "declared",
  labelsSeen: [],
  prompt: "Allow crm.deleteCustomer? It cannot be undone.",
  rule: "ask-before-listed-destructive",
};

interface Scripted {
  code: CodeTool;
  scripts: string[];
  answers: Answer[];
  runOptions: RunOptions[];
}

/** A code tool that returns the given results in order: the first to `execute`, the rest to `resume`. */
function codeToolReturning(...results: CodeResult[]): Scripted {
  const scripted: Scripted = {
    scripts: [],
    answers: [],
    runOptions: [],
    code: {
      name: "code",
      description: "Run code against the tools.",
      inputSchema: {
        type: "object",
        properties: { code: { type: "string" } },
        required: ["code"],
      },
      typings: "declare const codemode: {};",
      direct: [],
      untypedTools: [],
      close: async () => {},
      run: (input, options) => scripted.code.execute(input as { code: string }, options),
      async execute({ code }, options = {}) {
        scripted.scripts.push(code);
        scripted.runOptions.push(options);
        return next();
      },
      async resume(_journal, answer, options = {}) {
        scripted.answers.push(answer);
        scripted.runOptions.push(options);
        return next();
      },
      plan() {
        throw new Error("The test gives no approvePlan, so nothing dry-runs.");
      },
      applyPlan() {
        throw new Error("The test gives no approvePlan, so no plan is answered.");
      },
    },
  };
  const next = () => {
    const result = results.shift();
    if (result === undefined) throw new Error("The test scripted too few results.");
    return result;
  };
  return scripted;
}

const sdkCall: AiSdkCall = { toolCallId: "tool-call-1", messages: [] };
const toolCall = sdkCall as never;

/** What the AI SDK would send the model for an output it stored, as it asks in each later request. */
function modelReads(tool: unknown, output: unknown, input: unknown = {}) {
  const { toModelOutput } = tool as {
    toModelOutput(options: { toolCallId: string; input: unknown; output: unknown }): unknown;
  };
  return toModelOutput({ toolCallId: "tool-call-1", input, output });
}

function call(code: CodeTool, options?: AiSdkToolOptions, script = "return 1;") {
  const execute = aiSdkTools(code, options).code?.execute;
  if (execute === undefined) throw new Error("The tool has no execute function.");
  return execute({ code: script }, toolCall);
}

describe("aiSdkTools", () => {
  it("shows the model lockgate's prompt and input schema", () => {
    const { code } = codeToolReturning();

    const tool = aiSdkTools(code).code;

    expect(tool?.description).toBe("Run code against the tools.");
    expect(tool?.inputSchema).toMatchObject({ jsonSchema: code.inputSchema });
  });

  it("returns the script's value", async () => {
    const scripted = codeToolReturning({
      status: "completed",
      value: { total: 12 },
      artifacts: [],
      journal,
    });

    const output = await call(scripted.code, {}, "return { total: 12 };");

    expect(output).toEqual({ total: 12 });
    expect(scripted.scripts).toEqual(["return { total: 12 };"]);
  });

  it("throws a failed run's error with the code around it", async () => {
    const { code } = codeToolReturning({
      status: "failed",
      error: {
        message: "line 2: invoices is not defined",
        line: 2,
        codeExcerpt: "> 2 | return invoices;",
      },
      journal,
    });

    await expect(call(code)).rejects.toThrow(
      "line 2: invoices is not defined\n\n> 2 | return invoices;",
    );
  });

  it("denies a call that needs approval when the host has nobody to ask", async () => {
    const scripted = codeToolReturning(
      { status: "suspended", pending: deleteCustomer, journal },
      { status: "completed", value: "kept", artifacts: [], journal },
    );

    const output = await call(scripted.code);

    expect(output).toBe("kept");
    expect(scripted.answers).toEqual([
      { kind: "deny", reason: expect.stringContaining("nobody to ask") },
    ]);
  });

  it("asks the host about every call that needs approval, then finishes the run", async () => {
    const archive: PendingCall = { ...deleteCustomer, callId: "call-2", tool: "crm.archive" };
    const scripted = codeToolReturning(
      { status: "suspended", pending: deleteCustomer, journal },
      { status: "suspended", pending: archive, journal },
      { status: "completed", value: "done", artifacts: [], journal },
    );
    const asked: string[] = [];

    const output = await call(scripted.code, {
      approve: async (pending) => {
        asked.push(pending.tool);
        return pending.tool === "crm.archive"
          ? { kind: "allow" }
          : { kind: "deny", reason: "Too risky." };
      },
    });

    expect(output).toBe("done");
    expect(asked).toEqual(["crm.deleteCustomer", "crm.archive"]);
    expect(scripted.answers).toEqual([{ kind: "deny", reason: "Too risky." }, { kind: "allow" }]);
  });

  it("passes the abort signal and the host context to every part of the run", async () => {
    const scripted = codeToolReturning(
      { status: "suspended", pending: deleteCustomer, journal },
      { status: "completed", value: null, artifacts: [], journal },
    );
    const { signal } = new AbortController();
    const execute = aiSdkTools(scripted.code, {
      context: (received) => ({ user: "ada", toolCallId: received.toolCallId }),
    }).code.execute;

    await execute?.({ code: "return null;" }, { ...sdkCall, abortSignal: signal } as never);

    const expected = { signal, context: { user: "ada", toolCallId: "tool-call-1" } };
    expect(scripted.runOptions).toEqual([expected, expected]);
  });

  it("hands every finished run to the host, failed ones too", async () => {
    const failed: CodeResult = { status: "failed", error: { message: "boom" }, journal };
    const { code } = codeToolReturning(failed);
    const runs: unknown[] = [];

    await expect(call(code, { onRun: (run) => runs.push(run) })).rejects.toThrow("boom");

    expect(runs).toEqual([failed]);
  });
});

describe("aiSdkTools typing and settings", () => {
  it("types the code tool's input as a code string", () => {
    const { code } = codeToolReturning();

    expectTypeOf(aiSdkTools(code).code).toEqualTypeOf<Tool<{ code: string }, Json>>();
  });

  it("passes strict to the code tool, and leaves it unset otherwise", () => {
    const { code } = codeToolReturning();

    expect(aiSdkTools(code, { strict: true }).code.strict).toBe(true);
    expect(aiSdkTools(code).code.strict).toBeUndefined();
  });
});

describe("aiSdkTools output", () => {
  const called: Journal = {
    formatVersion: 2,
    runId: "run-2",
    events: ["crm.getCustomer", "billing.listInvoices", "crm.getCustomer"].map((name, index) => ({
      type: "tool.requested" as const,
      callId: `call-${index + 1}`,
      tool: name,
      input: {},
      runId: "run-2",
      seq: index,
      at: "2026-12-09T00:00:00.000Z",
    })),
  };
  const table = { name: "table", value: { rows: [1, 2] } };

  it("gives the model a script's value as it is: a string as text, the rest as JSON", async () => {
    const { code } = codeToolReturning();
    const tool = aiSdkTools(code).code;

    expect(await modelReads(tool, { total: 12 })).toEqual({ type: "json", value: { total: 12 } });
    expect(await modelReads(tool, "done")).toEqual({ type: "text", value: "done" });
  });

  it("returns the run's details to the host with runDetails, and the result alone to the model", async () => {
    const { code } = codeToolReturning({
      status: "completed",
      value: { total: 12 },
      artifacts: [table],
      journal: called,
    });
    const tool = aiSdkTools(code, { output: runDetails }).code;

    const output = await tool.execute?.({ code: "return 1;" }, toolCall);

    expect(output).toEqual({
      result: { total: 12 },
      tools: ["crm.getCustomer", "billing.listInvoices"],
      artifacts: [table],
    });
    expect(await modelReads(tool, output)).toEqual({ type: "json", value: { total: 12 } });
  });

  it("lets the host shape the output and say what the model reads of it", async () => {
    const { code } = codeToolReturning({
      status: "completed",
      value: [1, 2, 3],
      artifacts: [],
      journal,
    });
    const tool = aiSdkTools(code, {
      output: {
        of: (run) => ({ rows: run.value, runId: run.journal.runId }),
        forModel: (output) => `${(output.rows as number[]).length} rows`,
      },
    }).code;

    const output = await tool.execute?.({ code: "return 1;" }, toolCall);

    expect(output).toEqual({ rows: [1, 2, 3], runId: "run-1" });
    expect(await modelReads(tool, output)).toEqual({ type: "text", value: "3 rows" });
  });
});

describe("aiSdkTools with tools the model calls directly", () => {
  async function invoices() {
    const listInvoices: ToolDescriptor = {
      name: "billing.listInvoices",
      description: "Lists invoices.",
      input: { type: "object", properties: { customerId: { type: "string" } } },
      effects: "read",
      effectsSource: "declared",
      direct: true,
      invoke: async () => [{ amount: 7_000 }, { amount: 1_200 }],
      forModel: (output, input) => ({
        count: (output as unknown[]).length,
        for: (input as { customerId: string }).customerId,
      }),
    };
    const code = codeMode({
      registry: await createRegistry([listInvoices]),
      sandbox: { executor: fakeExecutor() },
      rules: defaultRules(),
    });
    return code;
  }

  it("returns the whole output to the host and the tool's forModel of it to the model", async () => {
    const tool = aiSdkTools(await invoices()).billing_listInvoices;
    const input = { customerId: "acme" };

    const output = await tool?.execute?.(input as never, toolCall);

    expect(output).toEqual([{ amount: 7_000 }, { amount: 1_200 }]);
    expect(await modelReads(tool, output, input)).toEqual({
      type: "json",
      value: { count: 2, for: "acme" },
    });
  });

  it("carries the model's reading in runDetails, so a later request needs no tool to find it", async () => {
    const tool = aiSdkTools(await invoices(), { output: runDetails }).billing_listInvoices;

    const output = await tool?.execute?.({ customerId: "acme" } as never, toolCall);

    expect(output).toMatchObject({
      result: [{ amount: 7_000 }, { amount: 1_200 }],
      modelResult: { count: 2, for: "acme" },
      tools: ["billing.listInvoices"],
    });
    expect(await modelReads(tool, output)).toEqual({
      type: "json",
      value: { count: 2, for: "acme" },
    });
  });
});
