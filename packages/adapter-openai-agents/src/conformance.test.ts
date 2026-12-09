import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { RunContext } from "@openai/agents";
import { openaiAgentsTool } from "./openai-agents-tool.js";

describeAdapterConformance((code, options) => {
  const tool = openaiAgentsTool(code, options);
  return {
    description: tool.description,
    inputSchema: tool.parameters,
    async call(script, { signal } = {}) {
      const text = await tool.invoke(new RunContext(), JSON.stringify({ code: script }), {
        ...(signal && { signal }),
      });
      return text.startsWith("Error: ")
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
  };
});
