import {
  type Approve,
  type ApprovePlan,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { ToolMessage } from "@langchain/core/messages";
import { DynamicStructuredTool, type ToolRunnableConfig } from "@langchain/core/tools";
import type { JsonSchema7Type } from "@langchain/core/utils/json_schema";

export interface LangChainToolOptions<HostContext = unknown> {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /**
   * Answers the whole plan of a script at once, before it runs: the script is dry-run, and
   * `allow` makes all of its planned changes without asking about each. Calls outside the plan
   * still go to `approve`. Reads run twice. See `code.plan`.
   */
  approvePlan?: ApprovePlan;
  /**
   * The host context for a run: the user, the tenant. It reaches your tools and never the sandbox.
   * Without it, the host context is the `context` of the LangChain or LangGraph run.
   */
  context?: (config: ToolRunnableConfig) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * The lockgate code tool as a LangChain tool, for an agent, a LangGraph tool node or a loop of your own.
 * A failed run never throws: the model receives text that starts with "Error:", with the line
 * and the code around it. When LangChain calls the tool with a tool call, the message has status "error".
 *
 * @deprecated Use `langchainTools`. It returns the code tool and the direct tools as the array an agent takes.
 */
export function langchainTool<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: LangChainToolOptions<HostContext> = {},
): DynamicStructuredTool {
  return toolFor(code, options);
}

/** The code tool together with every tool the model may call directly (`direct` of `codeMode`). */
export function langchainTools<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: LangChainToolOptions<HostContext> = {},
): DynamicStructuredTool[] {
  return [code, ...code.direct].map((gateTool) => toolFor(gateTool, options));
}

function toolFor<HostContext>(
  code: GateTool<HostContext>,
  options: LangChainToolOptions<HostContext>,
): DynamicStructuredTool {
  return new DynamicStructuredTool({
    name: code.name,
    description: code.description,
    schema: code.inputSchema as JsonSchema7Type,
    async func(input: unknown, _runManager, config: ToolRunnableConfig = {}) {
      const hostContext = options.context
        ? options.context(config)
        : (config.context as HostContext | undefined);
      const run = await runToEnd(code, input, options, {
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
function failure(message: string, code: GateTool, config: ToolRunnableConfig) {
  const content = `Error: ${message}`;
  const toolCallId = config.toolCall?.id;
  if (toolCallId === undefined) return content;
  return new ToolMessage({ content, tool_call_id: toolCallId, name: code.name, status: "error" });
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
