import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import type { ToolExecutionOptions } from "ai";
import { describe, expect, it } from "vitest";
import { type AiSdkToolOptions, aiSdkTools } from "./ai-sdk-tool.js";

const toolCall = {
  toolCallId: "tool-call-1",
  messages: [],
} as unknown as ToolExecutionOptions<unknown>;

const SCRIPT = `
  const customer = await codemode.crm.find({ id: "acme" });
  try {
    return await codemode.crm.archive({ id: customer });
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

async function runWith(options: AiSdkToolOptions) {
  const invoked: string[] = [];
  const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async () => {
      invoked.push(name);
      return "acme";
    },
  });
  const code = codeMode({
    registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
    sandbox: { executor: fakeExecutor() },
    rules: defaultRules(),
  });
  const output = await aiSdkTools(code, options).code?.execute?.({ code: SCRIPT }, toolCall);
  return { output, invoked };
}

describe("aiSdkTools with a real run that needs approval", () => {
  it("runs the write after the host approves it, and the read only once", async () => {
    const asked: unknown[] = [];

    const { output, invoked } = await runWith({
      approve: (pending) => {
        asked.push({ tool: pending.tool, input: pending.input });
        return { kind: "allow" };
      },
    });

    expect(asked).toEqual([{ tool: "crm.archive", input: { id: "acme" } }]);
    expect(output).toBe("acme");
    expect(invoked).toEqual(["crm.find", "crm.archive"]);
  });

  it("lets the script handle a denial when the host has nobody to ask", async () => {
    const { output, invoked } = await runWith({});

    expect(output).toMatch(/^not archived: .*nobody to ask/);
    expect(invoked).toEqual(["crm.find"]);
  });
});
