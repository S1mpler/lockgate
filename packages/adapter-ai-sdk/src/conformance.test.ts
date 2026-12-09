import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { asSchema, type ToolExecutionOptions } from "ai";
import { aiSdkTool } from "./ai-sdk-tool.js";

describeAdapterConformance(async (code, options) => {
  const tool = aiSdkTool(code, options);
  return {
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
