import {
  type AdapterUnderTest,
  describeAdapterConformance,
  type ModelReceives,
} from "@forceps/lockgate-testkit";
import { describe } from "vitest";
import { openaiTools } from "./openai-tool.js";

function received(text: string): ModelReceives {
  return text.startsWith("Error: ")
    ? { kind: "error", message: text }
    : { kind: "value", value: JSON.parse(text) };
}

describe("for the Responses API", () => {
  describeAdapterConformance((code, options): AdapterUnderTest => {
    const tools = openaiTools(code, options).responses;
    const [definition] = tools.definitions;
    return {
      toolNames: tools.definitions.map((each) => each.name),
      async callTool(name, input) {
        const call = { call_id: "call_2", name, arguments: JSON.stringify(input) };
        return received(String((await tools.handle(call)).output));
      },
      description: definition?.description ?? "",
      inputSchema: definition?.parameters ?? {},
      async call(script, { signal } = {}) {
        const call = {
          call_id: "call_1",
          name: code.name,
          arguments: JSON.stringify({ code: script }),
        };
        const item = await tools.handle(call, { ...(signal && { signal }) });
        return received(String(item.output));
      },
    };
  });
});

describe("for the Chat Completions API", () => {
  describeAdapterConformance((code, options): AdapterUnderTest => {
    const tools = openaiTools(code, options).chat;
    const [definition] = tools.definitions;
    return {
      toolNames: tools.definitions.map((each) => each.function.name),
      async callTool(name, input) {
        const call = { id: "call_2", function: { name, arguments: JSON.stringify(input) } };
        return received(String((await tools.handle(call)).content));
      },
      description: definition?.function.description ?? "",
      inputSchema: definition?.function.parameters ?? {},
      async call(script, { signal } = {}) {
        const call = {
          id: "call_1",
          function: { name: code.name, arguments: JSON.stringify({ code: script }) },
        };
        const message = await tools.handle(call, { ...(signal && { signal }) });
        return received(String(message.content));
      },
    };
  });
});
