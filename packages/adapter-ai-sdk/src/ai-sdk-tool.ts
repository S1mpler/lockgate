import {
  type Approve,
  type CodeTool,
  type FinishedRun,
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
  return tool({
    description: code.description,
    inputSchema: jsonSchema<{ code: string }>(code.inputSchema as JSONSchema7),
    async execute(input, call) {
      const run = await runToEnd(code, input.code, options.approve, {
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
