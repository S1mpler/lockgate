import {
  type AdapterUnderTest,
  describeAdapterConformance,
  type ModelReceives,
} from "@forceps/lockgate-testkit";
import { describe } from "vitest";
import { openaiTool } from "./openai-tool.js";

function received(text: string): ModelReceives {
  return text.startsWith("Error: ")
    ? { kind: "error", message: text }
    : { kind: "value", value: JSON.parse(text) };
}

describe("for the Responses API", () => {
  describeAdapterConformance((code, options): AdapterUnderTest => {
    const { definition, handle } = openaiTool(code, options).responses;
    return {
      description: definition.description ?? "",
      inputSchema: definition.parameters,
      async call(script, { signal } = {}) {
        const call = { call_id: "call_1", arguments: JSON.stringify({ code: script }) };
        const item = await handle(call, { ...(signal && { signal }) });
        return received(String(item.output));
      },
    };
  });
});

describe("for the Chat Completions API", () => {
  describeAdapterConformance((code, options): AdapterUnderTest => {
    const { definition, handle } = openaiTool(code, options).chat;
    return {
      description: definition.function.description ?? "",
      inputSchema: definition.function.parameters,
      async call(script, { signal } = {}) {
        const call = { id: "call_1", function: { arguments: JSON.stringify({ code: script }) } };
        const message = await handle(call, { ...(signal && { signal }) });
        return received(String(message.content));
      },
    };
  });
});
