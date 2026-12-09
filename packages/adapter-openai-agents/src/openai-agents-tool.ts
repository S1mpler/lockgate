import {
  type Approve,
  type CodeTool,
  type FinishedRun,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { type FunctionTool, type RunContext, tool } from "@openai/agents";

export interface OpenAIAgentsToolOptions<Context = unknown> {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /**
   * The host context for a run: the user, the tenant. It reaches your tools and never the sandbox.
   * Without it, the host context is the `context` you gave to the Agents SDK's `run`.
   */
  context?: (runContext: RunContext<Context> | undefined) => unknown;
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
 */
export function openaiAgentsTool<Context = unknown>(
  code: CodeTool,
  options: OpenAIAgentsToolOptions<Context> = {},
): FunctionTool<Context, StrictParameters, string> {
  return tool<StrictParameters, Context, string>({
    name: code.name,
    description: code.description,
    parameters: code.inputSchema as StrictParameters,
    strict: true,
    async execute(input, runContext, details) {
      const script = scriptIn(input);
      if (script === undefined) return failure('The arguments need a "code" string.');
      const hostContext = options.context ? options.context(runContext) : runContext?.context;
      const run = await runToEnd(code, script, options.approve, {
        ...(details?.signal && { signal: details.signal }),
        ...(hostContext !== undefined && { context: hostContext }),
      });
      options.onRun?.(run);
      return run.status === "completed" ? JSON.stringify(run.value) : failure(explain(run.error));
    },
  });
}

function scriptIn(input: unknown): string | undefined {
  const code = (input as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

function failure(message: string): string {
  return `Error: ${message}`;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
