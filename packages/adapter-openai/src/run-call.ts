import {
  type Approve,
  type CodeTool,
  type FinishedRun,
  type RunError,
  runToEnd,
} from "@lockgate/core";

/** A function call from either OpenAI API, reduced to what the adapter reads. */
export interface FunctionCall {
  id: string;
  /** The arguments as the model wrote them: a JSON string. */
  arguments: string;
}

export interface OpenAIToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: FunctionCall) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * Runs the script of one function call and returns the text for the model.
 * OpenAI's tool outputs have no error flag, so a failure is text that starts with "Error:".
 */
export async function outputOf(
  code: CodeTool,
  call: FunctionCall,
  options: OpenAIToolOptions,
  signal: AbortSignal | undefined,
): Promise<string> {
  const script = scriptIn(call.arguments);
  if (script === undefined) return failure('The arguments must be JSON with a "code" string.');

  const run = await runToEnd(code, script, options.approve, {
    ...(signal && { signal }),
    ...(options.context && { context: options.context(call) }),
  });
  options.onRun?.(run);
  return run.status === "completed" ? JSON.stringify(run.value) : failure(explain(run.error));
}

function scriptIn(argumentsJson: string): string | undefined {
  try {
    const code = (JSON.parse(argumentsJson) as { code?: unknown } | null)?.code;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
}

function failure(message: string): string {
  return `Error: ${message}`;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
