import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { anthropicTools } from "./anthropic-tool.js";

describeAdapterConformance((code, options) => {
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
    description: tools.definitions[0]?.description ?? "",
    inputSchema: tools.definitions[0]?.input_schema ?? {},
    async call(script, { signal } = {}) {
      const toolUse = { id: "toolu_1", name: code.name, input: { code: script } };
      const result = await tools.handle(toolUse, { ...(signal && { signal }) });
      const text = String(result.content);
      return result.is_error
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
  };
});
