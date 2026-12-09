import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { RunContext } from "@openai/agents";
import { describe, expect, it } from "vitest";
import { type OpenAIAgentsToolOptions, openaiAgentsTools } from "./openai-agents-tool.js";

interface Session {
  userId: string;
}

async function crm(options?: OpenAIAgentsToolOptions<Session>) {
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
  return { code, tool: codeToolOf(openaiAgentsTools(code, options)), contexts };
}

const FIND = JSON.stringify({ code: "return await codemode.crm.find({});" });

/** The code tool is the first of the tools an adapter returns. */
function codeToolOf<Tool>(tools: Tool[]): Tool {
  const [codeTool] = tools;
  if (codeTool === undefined) throw new Error("The adapter returned no tools.");
  return codeTool;
}

describe("openaiAgentsTools", () => {
  it("is a strict function tool named after the code tool, with no approval step of the SDK", async () => {
    const { code, tool } = await crm();

    expect(tool).toMatchObject({ type: "function", name: code.name, strict: true });
    expect(await tool.needsApproval(new RunContext(), { code: "" })).toBe(false);
  });

  it("uses the context of the Agents run as the host context", async () => {
    const { tool, contexts } = await crm();

    await tool.invoke(new RunContext({ userId: "user_7" }), FIND);

    expect(contexts).toEqual([{ userId: "user_7" }]);
  });

  it("lets the host derive the host context from the run context", async () => {
    const { tool, contexts } = await crm({
      context: (runContext) => ({ tenant: `tenant-of-${runContext?.context.userId}` }),
    });

    await tool.invoke(new RunContext({ userId: "user_7" }), FIND);

    expect(contexts).toEqual([{ tenant: "tenant-of-user_7" }]);
  });

  it("returns an error text for arguments without code", async () => {
    const { tool } = await crm();

    const text = await tool.invoke(new RunContext({ userId: "user_7" }), "{}");

    expect(text).toMatch(/^Error: .*"code" string/);
  });
});
