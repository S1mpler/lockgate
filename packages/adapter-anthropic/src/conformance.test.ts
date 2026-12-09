import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { anthropicTool } from "./anthropic-tool.js";

describeAdapterConformance((code, options) => {
  const tool = anthropicTool(code, options);
  return {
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
