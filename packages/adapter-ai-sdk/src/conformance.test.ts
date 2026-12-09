import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { asSchema, type ToolExecutionOptions } from "ai";
import { aiSdkTool, aiSdkTools } from "./ai-sdk-tool.js";

describeAdapterConformance(async (code, options) => {
  const tool = aiSdkTool(code, options);
  const tools = aiSdkTools(code, options);
  return {
    toolNames: Object.keys(tools),
    async callTool(name, input) {
      const call = { toolCallId: "tool-call-2", messages: [] };
      try {
        const value = await tools[name]?.execute?.(
          input as Record<string, unknown>,
          call as unknown as ToolExecutionOptions<unknown>,
        );
        return { kind: "value", value };
      } catch (error) {
        return { kind: "error", message: (error as Error).message };
      }
    },
    description: typeof tool.description === "string" ? tool.description : "",
    inputSchema: await asSchema(tool.inputSchema).jsonSchema,
    async call(script, { signal } = {}) {
      const call = { toolCallId: "tool-call-1", messages: [], abortSignal: signal };
      try {
        const value = await tool.execute?.(
          { code: script },
          call as unknown as ToolExecutionOptions<unknown>,
        );
        return { kind: "value", value };
      } catch (error) {
        return { kind: "error", message: (error as Error).message };
      }
    },
  };
});
