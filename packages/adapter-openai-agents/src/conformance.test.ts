import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { RunContext } from "@openai/agents";
import { openaiAgentsTools } from "./openai-agents-tool.js";

/** The code tool is the first of the tools an adapter returns. */
function codeToolOf<Tool>(tools: Tool[]): Tool {
  const [codeTool] = tools;
  if (codeTool === undefined) throw new Error("The adapter returned no tools.");
  return codeTool;
}

describeAdapterConformance((code, options) => {
  const tools = openaiAgentsTools(code, options);
  const tool = codeToolOf(tools);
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
