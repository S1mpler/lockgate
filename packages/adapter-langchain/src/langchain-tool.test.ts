import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import { type LangChainToolOptions, langchainTools } from "./langchain-tool.js";

async function crm(options?: LangChainToolOptions) {
  const contexts: unknown[] = [];
  const find: ToolDescriptor = {
    name: "crm.find",
    description: "",
    input: { type: "object" },
    effects: "read",
    effectsSource: "declared",
    invoke: async (_input, { context }) => {
      contexts.push(context);
      return "found";
    },
  };
  const code = codeMode({
    registry: await createRegistry([find]),
    sandbox: { executor: fakeExecutor() },
    rules: defaultRules(),
  });
  return { code, tool: codeToolOf(langchainTools(code, options)), contexts };
}

const FIND = { code: "return await codemode.crm.find({});" };
const toolCall = (args: Record<string, unknown>) => ({
  type: "tool_call" as const,
  id: "call_1",
  name: "code",
  args,
});

/** The code tool is the first of the tools an adapter returns. */
function codeToolOf<Tool>(tools: Tool[]): Tool {
  const [codeTool] = tools;
  if (codeTool === undefined) throw new Error("The adapter returned no tools.");
  return codeTool;
}

describe("langchainTools", () => {
  it("is named after the code tool", async () => {
    const { code, tool } = await crm();

    expect(tool.name).toBe(code.name);
  });

  it("answers a tool call with a tool message for that call", async () => {
    const { tool } = await crm();

    const message = await tool.invoke(toolCall(FIND));

    expect(message).toMatchObject({
      tool_call_id: "call_1",
      name: "code",
      status: "success",
      content: '"found"',
    });
  });

  it("marks the tool message of a failed run as an error", async () => {
    const { tool } = await crm();

    const message = await tool.invoke(toolCall({ code: "throw new Error('no invoices');" }));

    expect(message).toMatchObject({
      tool_call_id: "call_1",
      status: "error",
      content: expect.stringMatching(/^Error: .*no invoices/),
    });
  });

  it("uses the context of the LangChain run as the host context", async () => {
    const { tool, contexts } = await crm();

    await tool.invoke(FIND, { context: { userId: "user_7" } });

    expect(contexts).toEqual([{ userId: "user_7" }]);
  });

  it("lets the host derive the host context from the run's config", async () => {
    const { tool, contexts } = await crm({
      context: (config) => ({ thread: config.configurable?.thread_id }),
    });

    await tool.invoke(FIND, { configurable: { thread_id: "thread_3" } });

    expect(contexts).toEqual([{ thread: "thread_3" }]);
  });
});
