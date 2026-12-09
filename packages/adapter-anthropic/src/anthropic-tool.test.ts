import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import { type AnthropicToolOptions, anthropicTools } from "./anthropic-tool.js";

const ARCHIVE_OR_EXPLAIN = `
  try {
    return await codemode.crm.archive({ id: "acme" });
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

async function crm(options?: AnthropicToolOptions) {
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
  return { code, tools: anthropicTools(code, options), invoked, contexts };
}

const toolUse = (code: unknown) => ({ id: "toolu_1", name: "code", input: { code } });

describe("anthropicTools, in a loop of your own", () => {
  it("defines the tool with lockgate's prompt and input schema", async () => {
    const { code, tools } = await crm();

    expect(tools.definitions).toEqual([
      { name: "code", description: code.description, input_schema: code.inputSchema },
    ]);
  });

  it("returns the script's value as a tool_result for the same tool_use", async () => {
    const { tools } = await crm();

    const result = await tools.handle(toolUse("return { found: await codemode.crm.find({}) };"));

    expect(result).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_1",
      content: '{"found":"crm.find done"}',
    });
  });

  it("returns a failed run as an error result with the line and the code", async () => {
    const { tools } = await crm();

    const result = await tools.handle(toolUse("const a = 1;\nreturn missing + a;"));

    expect(result).toMatchObject({ tool_use_id: "toolu_1", is_error: true });
    expect(result.content).toContain("missing is not defined");
    expect(result.content).toContain("> 2 | return missing + a;");
  });

  it("returns an error result for an input without code", async () => {
    const { tools } = await crm();

    expect(await tools.handle(toolUse(undefined))).toMatchObject({
      is_error: true,
      content: 'The input needs a "code" string.',
    });
  });

  it("denies a call that needs approval when the host has nobody to ask", async () => {
    const { tools, invoked } = await crm();

    const result = await tools.handle(toolUse(ARCHIVE_OR_EXPLAIN));

    expect(result.content).toContain("nobody to ask");
    expect(invoked).toEqual([]);
  });

  it("runs the call after the host approves it", async () => {
    const asked: string[] = [];
    const { tools } = await crm({
      approve: (pending) => {
        asked.push(pending.tool);
        return { kind: "allow" };
      },
    });

    const result = await tools.handle(toolUse(ARCHIVE_OR_EXPLAIN));

    expect(asked).toEqual(["crm.archive"]);
    expect(result.content).toBe('"crm.archive done"');
  });

  it("gives the host's context to the tools and every finished run to onRun", async () => {
    const statuses: string[] = [];
    const { tools, contexts } = await crm({
      context: (use) => ({ toolUseId: use.id }),
      onRun: (run) => statuses.push(run.status),
    });

    await tools.handle(toolUse("return await codemode.crm.find({});"));
    await tools.handle(toolUse("throw new Error('boom');"));

    expect(contexts).toEqual([{ toolUseId: "toolu_1" }]);
    expect(statuses).toEqual(["completed", "failed"]);
  });

  it("fails the run when the host aborts", async () => {
    const { tools } = await crm();
    const controller = new AbortController();
    controller.abort();

    const result = await tools.handle(toolUse("await new Promise(() => {});"), {
      signal: controller.signal,
    });

    expect(result).toMatchObject({ is_error: true, content: expect.stringContaining("cancelled") });
  });
});

describe("anthropicTools, with approval in a later request", () => {
  const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

  it("stops at the call that needs a person, then finishes in another process", async () => {
    const first = await crm({
      approve: () => ({ kind: "deny", reason: "start must not call approve" }),
    });
    const step = await first.tools.start(toolUse(ARCHIVE_OR_EXPLAIN));
    if (step.status !== "waiting") throw new Error("Expected a waiting call.");
    expect(step.waiting).toMatchObject({ callId: "toolu_1", pending: { tool: "crm.archive" } });
    expect(first.invoked).toEqual([]);

    const second = await crm({ context: (use) => use });
    const done = await second.tools.resume(stored(step.waiting), { kind: "allow" });

    expect(done).toEqual({
      status: "done",
      result: { type: "tool_result", tool_use_id: "toolu_1", content: '"crm.archive done"' },
    });
    expect(second.invoked).toEqual(["crm.archive"]);
    expect(second.contexts).toEqual([{ id: "toolu_1", input: { code: ARCHIVE_OR_EXPLAIN } }]);
  });

  it("finishes at once when nothing needs a person, and reports bad input", async () => {
    const { tools } = await crm();

    expect(await tools.start(toolUse("return 1;"))).toMatchObject({
      status: "done",
      result: { content: "1" },
    });
    expect(await tools.start(toolUse(undefined))).toMatchObject({
      status: "done",
      result: { is_error: true },
    });
  });

  it("hands a denied call back to the script", async () => {
    const { tools, invoked } = await crm();
    const step = await tools.start(toolUse(ARCHIVE_OR_EXPLAIN));
    if (step.status !== "waiting") throw new Error("Expected a waiting call.");

    const done = await tools.resume(step.waiting, { kind: "deny", reason: "Not today." });

    expect(done).toMatchObject({
      status: "done",
      result: { content: expect.stringContaining("Not today.") },
    });
    expect(invoked).toEqual([]);
  });
});
