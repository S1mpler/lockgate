import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import { openaiTools } from "./openai-tool.js";
import type { OpenAIToolOptions } from "./run-call.js";

const ARCHIVE_OR_EXPLAIN = `
  try {
    return await codemode.crm.archive({ id: "acme" });
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

async function crm(options?: OpenAIToolOptions) {
  const invoked: string[] = [];
  const contexts: unknown[] = [];
  const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async (_input, { context }) => {
      invoked.push(name);
      contexts.push(context);
      return `${name} done`;
    },
  });
  const code = codeMode({
    registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
    sandbox: { executor: fakeExecutor() },
    rules: defaultRules(),
  });
  return { code, tools: openaiTools(code, options), invoked, contexts };
}

const responsesCall = (code: string) => ({
  call_id: "call_1",
  name: "code",
  arguments: JSON.stringify({ code }),
});

describe("openaiTools for the Responses API", () => {
  it("defines a function tool with lockgate's prompt and input schema", async () => {
    const { code, tools } = await crm();

    expect(tools.responses.definitions).toEqual([
      {
        type: "function",
        name: "code",
        description: code.description,
        parameters: code.inputSchema,
        strict: false,
      },
    ]);
  });

  it("returns the script's value as the output of the same call", async () => {
    const { tools } = await crm();

    const output = await tools.responses.handle(
      responsesCall("return { found: await codemode.crm.find({}) };"),
    );

    expect(output).toEqual({
      type: "function_call_output",
      call_id: "call_1",
      output: '{"found":"crm.find done"}',
    });
  });

  it("returns a failed run as text that starts with Error and shows the line", async () => {
    const { tools } = await crm();

    const { output } = await tools.responses.handle(
      responsesCall("const a = 1;\nreturn missing + a;"),
    );

    expect(output).toMatch(/^Error: .*missing is not defined/);
    expect(output).toContain("> 2 | return missing + a;");
  });

  it.each([
    ["not JSON", "{code:", "Error: The arguments must be JSON."],
    ["JSON without code", "{}", 'Error: The input needs a "code" string.'],
    ["JSON null", "null", 'Error: The input needs a "code" string.'],
  ])("returns an error for arguments that are %s", async (_name, args, error) => {
    const { tools } = await crm();

    const { output } = await tools.responses.handle({
      call_id: "call_1",
      name: "code",
      arguments: args,
    });

    expect(output).toBe(error);
  });

  it("denies a call that needs approval when the host has nobody to ask", async () => {
    const { tools, invoked } = await crm();

    const { output } = await tools.responses.handle(responsesCall(ARCHIVE_OR_EXPLAIN));

    expect(output).toContain("nobody to ask");
    expect(invoked).toEqual([]);
  });

  it("runs the call after the host approves it", async () => {
    const { tools } = await crm({ approve: () => ({ kind: "allow" }) });

    const { output } = await tools.responses.handle(responsesCall(ARCHIVE_OR_EXPLAIN));

    expect(output).toBe('"crm.archive done"');
  });

  it("gives the host's context to the tools and every finished run to onRun", async () => {
    const statuses: string[] = [];
    const { tools, contexts } = await crm({
      context: (call) => ({ callId: call.id }),
      onRun: (run) => statuses.push(run.status),
    });

    await tools.responses.handle(responsesCall("return await codemode.crm.find({});"));
    await tools.responses.handle(responsesCall("throw new Error('boom');"));

    expect(contexts).toEqual([{ callId: "call_1" }]);
    expect(statuses).toEqual(["completed", "failed"]);
  });

  it("fails the run when the host aborts", async () => {
    const { tools } = await crm();
    const controller = new AbortController();
    controller.abort();

    const { output } = await tools.responses.handle(responsesCall("await new Promise(() => {});"), {
      signal: controller.signal,
    });

    expect(output).toMatch(/^Error: .*cancelled/);
  });
});

describe("openaiTools for the Chat Completions API", () => {
  const toolCall = (code: string) => ({
    id: "call_9",
    type: "function" as const,
    function: { name: "code", arguments: JSON.stringify({ code }) },
  });

  it("defines a function tool with lockgate's prompt and input schema", async () => {
    const { code, tools } = await crm();

    expect(tools.chat.definitions).toEqual([
      {
        type: "function",
        function: { name: "code", description: code.description, parameters: code.inputSchema },
      },
    ]);
  });

  it("returns the script's value as a tool message for the same call", async () => {
    const { tools } = await crm();

    const message = await tools.chat.handle(toolCall("return await codemode.crm.find({});"));

    expect(message).toEqual({ role: "tool", tool_call_id: "call_9", content: '"crm.find done"' });
  });

  it("returns a failed run as text that starts with Error", async () => {
    const { tools } = await crm();

    const message = await tools.chat.handle(toolCall("throw new Error('boom');"));

    expect(message.content).toMatch(/^Error: .*boom/);
  });
});

describe("openaiTools, with approval in a later request", () => {
  const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

  it("stops a Responses call at the tool that needs a person, then finishes in another process", async () => {
    const first = await crm();
    const step = await first.tools.responses.start(responsesCall(ARCHIVE_OR_EXPLAIN));
    if (step.status !== "waiting") throw new Error("Expected a waiting call.");
    expect(step.waiting).toMatchObject({ callId: "call_1", pending: { tool: "crm.archive" } });

    const second = await crm();
    const done = await second.tools.responses.resume(stored(step.waiting), { kind: "allow" });

    expect(done).toEqual({
      status: "done",
      output: { type: "function_call_output", call_id: "call_1", output: '"crm.archive done"' },
    });
    expect([first.invoked, second.invoked]).toEqual([[], ["crm.archive"]]);
  });

  it("does the same for a Chat Completions tool call", async () => {
    const { tools } = await crm();
    const toolCall = {
      id: "call_9",
      function: { name: "code", arguments: JSON.stringify({ code: ARCHIVE_OR_EXPLAIN }) },
    };

    const step = await tools.chat.start(toolCall);
    if (step.status !== "waiting") throw new Error("Expected a waiting call.");
    const done = await tools.chat.resume(stored(step.waiting), {
      kind: "deny",
      reason: "Not today.",
    });

    expect(done).toMatchObject({
      status: "done",
      output: {
        role: "tool",
        tool_call_id: "call_9",
        content: expect.stringContaining("Not today."),
      },
    });
  });

  it("finishes at once when nothing needs a person, and reports bad arguments", async () => {
    const { tools } = await crm();

    expect(await tools.responses.start(responsesCall("return 1;"))).toMatchObject({
      status: "done",
      output: { output: "1" },
    });
    expect(
      await tools.responses.start({ call_id: "call_1", name: "code", arguments: "{" }),
    ).toMatchObject({
      status: "done",
      output: { output: expect.stringMatching(/^Error: /) },
    });
  });
});
