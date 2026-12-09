import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { RunContext } from "@openai/agents";
import { openaiAgentsTool, openaiAgentsTools } from "./openai-agents-tool.js";

describeAdapterConformance((code, options) => {
  const tool = openaiAgentsTool(code, options);
  const tools = openaiAgentsTools(code, options);
  return {
    toolNames: tools.map((each) => each.name),
    async callTool(name, input) {
      const named = tools.find((each) => each.name === name);
      const text = String(await named?.invoke(new RunContext(), JSON.stringify(input)));
      return text.startsWith("Error: ")
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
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
