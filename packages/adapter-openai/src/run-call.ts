import {
  type Answer,
  type Approve,
  type CallStep,
  type CodeTool,
  type FinishedRun,
  type RunError,
  type RunOptions,
  resumeCall,
  runToEnd,
  scriptOf,
  startCall,
  type WaitingCall,
} from "@forceps/lockgate-core";

/** A function call from either OpenAI API, reduced to what the adapter reads. */
export interface FunctionCall {
  id: string;
  /** The arguments as the model wrote them: a JSON string. */
  arguments: string;
}

export interface OpenAIToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied. `start` and `resume` do not use it.
   */
  approve?: Approve;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: FunctionCall) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/** One step of a call that may wait for a human across requests. `Output` is the API's own item or message. */
export type OpenAIStep<Output> =
  | { status: "done"; output: Output }
  | { status: "waiting"; waiting: WaitingCall };

const BAD_ARGUMENTS = failure('The arguments must be JSON with a "code" string.');

/**
 * Runs the scripts of function calls and returns the text for the model.
 * OpenAI's tool outputs have no error flag, so a failure is text that starts with "Error:".
 */
export function callRunner(code: CodeTool, options: OpenAIToolOptions) {
  function runOptionsFor(call: FunctionCall, signal: AbortSignal | undefined): RunOptions {
    return {
      ...(signal && { signal }),
      ...(options.context && { context: options.context(call) }),
    };
  }

  function textOf(run: FinishedRun): string {
    options.onRun?.(run);
    return run.status === "completed" ? JSON.stringify(run.value) : failure(explain(run.error));
  }

  function stepOf(step: CallStep): OpenAIStep<string> {
    return step.status === "waiting" ? step : { status: "done", output: textOf(step.run) };
  }

  return {
    /** Runs to the end. `approve` answers every call that needs a human. */
    async toEnd(call: FunctionCall, signal?: AbortSignal): Promise<string> {
      const script = scriptIn(call.arguments);
      if (script === undefined) return BAD_ARGUMENTS;
      return textOf(await runToEnd(code, script, options.approve, runOptionsFor(call, signal)));
    },

    /** Runs until the script finishes or first needs a human. */
    async start(call: FunctionCall, signal?: AbortSignal): Promise<OpenAIStep<string>> {
      const script = scriptIn(call.arguments);
      if (script === undefined) return { status: "done", output: BAD_ARGUMENTS };
      return stepOf(await startCall(code, call.id, script, runOptionsFor(call, signal)));
    },

    async resume(
      waiting: WaitingCall,
      answer: Answer,
      signal?: AbortSignal,
    ): Promise<OpenAIStep<string>> {
      const call = { id: waiting.callId, arguments: JSON.stringify({ code: scriptOf(waiting) }) };
      return stepOf(await resumeCall(code, waiting, answer, runOptionsFor(call, signal)));
    },
  };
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
