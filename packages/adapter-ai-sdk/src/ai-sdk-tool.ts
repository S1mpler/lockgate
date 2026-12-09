import {
  type Approve,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  type Json,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { type JSONSchema7, jsonSchema, type Tool, type ToolExecutionOptions, tool } from "ai";

export interface AiSdkToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: ToolExecutionOptions<unknown>) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * The lockgate code tool as a Vercel AI SDK tool.
 * A completed run returns the script's value. A failed run throws,
 * so the model receives the error with its line and can fix the script.
 */
export function aiSdkTool(
  code: CodeTool,
  options: AiSdkToolOptions = {},
): Tool<{ code: string }, Json> {
  return toolFor<{ code: string }>(code, options);
}

/**
 * The code tool together with every tool the model may call directly (`direct` of `codeMode`),
 * keyed by the names the model calls them by. Spread it into `tools`.
 */
export function aiSdkTools(
  code: CodeTool,
  options: AiSdkToolOptions = {},
): Record<string, Tool<Record<string, unknown>, Json>> {
  return Object.fromEntries(
    [code, ...code.direct].map((gateTool) => [gateTool.name, toolFor(gateTool, options)]),
  );
}

function toolFor<Input>(gateTool: GateTool, options: AiSdkToolOptions): Tool<Input, Json> {
  return tool({
    description: gateTool.description,
    inputSchema: jsonSchema<Input>(gateTool.inputSchema as JSONSchema7),
    async execute(input: Input, call: ToolExecutionOptions<unknown>) {
      const run = await runToEnd(gateTool, input, options.approve, {
        ...(call.abortSignal && { signal: call.abortSignal }),
        ...(options.context && { context: options.context(call) }),
      });
      options.onRun?.(run);
      if (run.status === "failed") throw new Error(explain(run.error));
      return run.value;
    },
  });
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
