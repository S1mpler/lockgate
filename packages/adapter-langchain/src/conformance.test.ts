import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import type { ToolMessage } from "@langchain/core/messages";
import { describe } from "vitest";
import { langchainTool, langchainTools } from "./langchain-tool.js";

describe("called by a model, with a tool call", () => {
  describeAdapterConformance((code, options) => {
    const tool = langchainTool(code, options);
    const tools = langchainTools(code, options);
    return {
      toolNames: tools.map((each) => each.name),
      async callTool(name, input) {
        const named = tools.find((each) => each.name === name);
        const text = String(await named?.invoke(input as Record<string, unknown>));
        return text.startsWith("Error: ")
          ? { kind: "error", message: text }
          : { kind: "value", value: JSON.parse(text) };
      },
      description: tool.description,
      inputSchema: tool.schema,
      async call(script, { signal } = {}) {
        const toolCall = {
          type: "tool_call" as const,
          id: "call_1",
          name: tool.name,
          args: { code: script },
        };
        const message: ToolMessage = await tool.invoke(toolCall, { ...(signal && { signal }) });
        const text = String(message.content);
        return message.status === "error"
          ? { kind: "error", message: text }
          : { kind: "value", value: JSON.parse(text) };
      },
    };
  });
});

describe("called directly, with the input", () => {
  describeAdapterConformance((code, options) => {
    const tool = langchainTool(code, options);
    const tools = langchainTools(code, options);
    return {
      toolNames: tools.map((each) => each.name),
      async callTool(name, input) {
        const named = tools.find((each) => each.name === name);
        const text = String(await named?.invoke(input as Record<string, unknown>));
        return text.startsWith("Error: ")
          ? { kind: "error", message: text }
          : { kind: "value", value: JSON.parse(text) };
      },
      description: tool.description,
      inputSchema: tool.schema,
      async call(script, { signal } = {}) {
        const text = String(await tool.invoke({ code: script }, { ...(signal && { signal }) }));
        return text.startsWith("Error: ")
          ? { kind: "error", message: text }
          : { kind: "value", value: JSON.parse(text) };
      },
    };
  });
});
