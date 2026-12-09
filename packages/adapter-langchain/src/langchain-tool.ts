import {
  type Approve,
  type CodeTool,
  type FinishedRun,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { ToolMessage } from "@langchain/core/messages";
import { DynamicStructuredTool, type ToolRunnableConfig } from "@langchain/core/tools";
import type { JsonSchema7Type } from "@langchain/core/utils/json_schema";

export interface LangChainToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /**
   * The host context for a run: the user, the tenant. It reaches your tools and never the sandbox.
   * Without it, the host context is the `context` of the LangChain or LangGraph run.
   */
  context?: (config: ToolRunnableConfig) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * The lockgate code tool as a LangChain tool, for an agent, a LangGraph tool node or a loop of your own.
 * A failed run never throws: the model receives text that starts with "Error:", with the line
 * and the code around it. When LangChain calls the tool with a tool call, the message has status "error".
 */
export function langchainTool(
  code: CodeTool,
  options: LangChainToolOptions = {},
): DynamicStructuredTool {
  return new DynamicStructuredTool({
    name: code.name,
    description: code.description,
    schema: code.inputSchema as JsonSchema7Type,
    async func(input: unknown, _runManager, config: ToolRunnableConfig = {}) {
      const script = scriptIn(input);
      if (script === undefined) return failure('The input needs a "code" string.', code, config);
      const hostContext = options.context ? options.context(config) : config.context;
      const run = await runToEnd(code, script, options.approve, {
        ...(config.signal && { signal: config.signal }),
        ...(hostContext !== undefined && { context: hostContext }),
      });
      options.onRun?.(run);
      return run.status === "completed"
        ? JSON.stringify(run.value)
        : failure(explain(run.error), code, config);
    },
  });
}

/** Text for a direct call, and a tool message with status "error" when the call came from a model. */
function failure(message: string, code: CodeTool, config: ToolRunnableConfig) {
  const content = `Error: ${message}`;
  const toolCallId = config.toolCall?.id;
  if (toolCallId === undefined) return content;
  return new ToolMessage({ content, tool_call_id: toolCallId, name: code.name, status: "error" });
}

function scriptIn(input: unknown): string | undefined {
  const code = (input as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
