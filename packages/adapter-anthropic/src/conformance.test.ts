import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { anthropicTool, anthropicTools } from "./anthropic-tool.js";

describeAdapterConformance((code, options) => {
  const tool = anthropicTool(code, options);
  const tools = anthropicTools(code, options);
  return {
    toolNames: tools.definitions.map((definition) => definition.name),
    async callTool(name, input) {
      const result = await tools.handle({ id: "toolu_2", name, input });
      const text = String(result.content);
      return result.is_error
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
    description: tool.definition.description ?? "",
    inputSchema: tool.definition.input_schema,
    async call(script, { signal } = {}) {
      const toolUse = { id: "toolu_1", input: { code: script } };
      const result = await tool.handle(toolUse, { ...(signal && { signal }) });
      const text = String(result.content);
      return result.is_error
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
  };
});
