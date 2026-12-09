import {
  type Approve,
  type ApprovePlan,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  type Json,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { type JSONSchema7, jsonSchema, type Tool, type ToolExecutionOptions, tool } from "ai";

export interface AiSdkToolOptions<HostContext = unknown> {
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
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: ToolExecutionOptions<unknown>) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * The lockgate code tool as a Vercel AI SDK tool.
 * A completed run returns the script's value. A failed run throws,
 * so the model receives the error with its line and can fix the script.
 *
 * @deprecated Use `aiSdkTools`. It returns the code tool under its name, ready for `tools`, and the direct tools with it.
 */
export function aiSdkTool<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: AiSdkToolOptions<HostContext> = {},
): Tool<{ code: string }, Json> {
  return toolFor<{ code: string }, HostContext>(code, options);
}

/**
 * The code tool together with every tool the model may call directly (`direct` of `codeMode`),
 * keyed by the names the model calls them by. Spread it into `tools`.
 */
export function aiSdkTools<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: AiSdkToolOptions<HostContext> = {},
): Record<string, Tool<Record<string, unknown>, Json>> {
  return Object.fromEntries(
    [code, ...code.direct].map((gateTool) => [
      gateTool.name,
      toolFor<Record<string, unknown>, HostContext>(gateTool, options),
    ]),
  );
}

function toolFor<Input, HostContext>(
  gateTool: GateTool<HostContext>,
  options: AiSdkToolOptions<HostContext>,
): Tool<Input, Json> {
  return tool({
    description: gateTool.description,
    inputSchema: jsonSchema<Input>(gateTool.inputSchema as JSONSchema7),
    async execute(input: Input, call: ToolExecutionOptions<unknown>) {
      const run = await runToEnd(gateTool, input, options, {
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
