import type {
  Answer,
  CodeResult,
  CodeTool,
  Journal,
  PendingCall,
  RunOptions,
} from "@forceps/lockgate-core";
import type { ToolExecutionOptions } from "ai";
import { describe, expect, it } from "vitest";
import { type AiSdkToolOptions, aiSdkTools } from "./ai-sdk-tool.js";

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

const toolCall = {
  toolCallId: "tool-call-1",
  messages: [],
} as unknown as ToolExecutionOptions<unknown>;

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
    const scripted = codeToolReturning({ status: "completed", value: { total: 12 }, journal });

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
      { status: "completed", value: "kept", journal },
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
      { status: "completed", value: "done", journal },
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
      { status: "completed", value: null, journal },
    );
    const { signal } = new AbortController();
    const execute = aiSdkTools(scripted.code, {
      context: (sdkCall) => ({ user: "ada", toolCallId: sdkCall.toolCallId }),
    }).code?.execute;

    await execute?.({ code: "return null;" }, { ...toolCall, abortSignal: signal });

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
