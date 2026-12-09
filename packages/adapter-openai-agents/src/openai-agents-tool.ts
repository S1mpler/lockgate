import {
  type Approve,
  type ApprovePlan,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { type FunctionTool, type RunContext, tool } from "@openai/agents";

export interface OpenAIAgentsToolOptions<Context = unknown, HostContext = unknown> {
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
   * Without it, the host context is the `context` you gave to the Agents SDK's `run`.
   */
  context?: (runContext: RunContext<Context> | undefined) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/** The JSON schema form the Agents SDK takes for a strict function tool. lockgate's input schema fits it. */
type StrictParameters = {
  type: "object";
  properties: Record<string, never>;
  required: string[];
  additionalProperties: false;
};

/**
 * The lockgate code tool as a function tool for an agent of the OpenAI Agents SDK.
 * A failed run never throws: the model receives text that starts with "Error:",
 * with the line and the code around it. The SDK would replace a thrown error with a fixed sentence.
 *
 * @deprecated Use `openaiAgentsTools`. It returns the code tool and the direct tools as the array an agent takes.
 */
export function openaiAgentsTool<Context = unknown, HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: OpenAIAgentsToolOptions<Context, HostContext> = {},
): FunctionTool<Context, StrictParameters, string> {
  return tool<StrictParameters, Context, string>({
    name: code.name,
    description: code.description,
    parameters: code.inputSchema as StrictParameters,
    strict: true,
    execute: executeThrough(code, options),
  });
}

/**
 * The code tool together with every tool the model may call directly (`direct` of `codeMode`).
 * The direct tools are not strict, because the schemas of a host's tools need not fit strict mode.
 */
export function openaiAgentsTools<Context = unknown, HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: OpenAIAgentsToolOptions<Context, HostContext> = {},
): Array<FunctionTool<Context, StrictParameters | LooseParameters, string>> {
  const direct = code.direct.map((directTool) =>
    tool<LooseParameters, Context, string>({
      name: directTool.name,
      description: directTool.description,
      parameters: directTool.inputSchema as LooseParameters,
      strict: false,
      execute: executeThrough(directTool, options),
    }),
  );
  return [openaiAgentsTool(code, options), ...direct];
}

/** The JSON schema form the Agents SDK takes for a function tool that is not strict. */
type LooseParameters = {
  type: "object";
  properties: Record<string, never>;
  required: string[];
  additionalProperties: true;
};

function executeThrough<Context, HostContext>(
  gateTool: GateTool<HostContext>,
  options: OpenAIAgentsToolOptions<Context, HostContext>,
) {
  return async (
    input: unknown,
    runContext?: RunContext<Context>,
    details?: { signal?: AbortSignal },
  ): Promise<string> => {
    const hostContext = options.context
      ? options.context(runContext)
      : (runContext?.context as HostContext | undefined);
    const run = await runToEnd(gateTool, input, options, {
      ...(details?.signal && { signal: details.signal }),
      ...(hostContext !== undefined && { context: hostContext }),
    });
    options.onRun?.(run);
    return run.status === "completed" ? JSON.stringify(run.value) : failure(explain(run.error));
  };
}

function failure(message: string): string {
  return `Error: ${message}`;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
