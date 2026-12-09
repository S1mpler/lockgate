import {
  type Answer,
  type Approve,
  type ApprovePlan,
  type CallStep,
  type FinishedRun,
  type GateTool,
  inputOf,
  modelValueOf,
  type RunError,
  type RunOptions,
  resumeCall,
  runToEnd,
  startCall,
  type WaitingCall,
} from "@forceps/lockgate-core";

/** A function call from either OpenAI API, reduced to what the adapter reads. */
export interface FunctionCall {
  id: string;
  /** The arguments as the model wrote them: a JSON string. */
  arguments: string;
}

export interface OpenAIToolOptions<HostContext = unknown> {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied. `start` and `resume` do not use it.
   */
  approve?: Approve;
  /**
   * Answers the whole plan of a script at once, before it runs: the script is dry-run, and
   * `allow` makes all of its planned changes without asking about each. Calls outside the plan
   * still go to `approve`. Reads run twice. See `code.plan`.
   */
  approvePlan?: ApprovePlan;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: FunctionCall) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/** One step of a call that may wait for a human across requests. `Output` is the API's own item or message. */
export type OpenAIStep<Output> =
  | { status: "done"; output: Output }
  | { status: "waiting"; waiting: WaitingCall };

const NOT_JSON = failure("The arguments must be JSON.");

/**
 * Runs function calls to one tool and returns the text for the model.
 * OpenAI's tool outputs have no error flag, so a failure is text that starts with "Error:".
 */
export function callRunner<HostContext>(
  code: GateTool<HostContext>,
  options: OpenAIToolOptions<HostContext>,
) {
  function runOptionsFor(
    call: FunctionCall,
    signal: AbortSignal | undefined,
  ): RunOptions<HostContext> {
    return {
      ...(signal && { signal }),
      ...(options.context && { context: options.context(call) }),
    };
  }

  function textOf(run: FinishedRun): string {
    options.onRun?.(run);
    return run.status === "completed"
      ? JSON.stringify(modelValueOf(run))
      : failure(explain(run.error));
  }

  function stepOf(step: CallStep): OpenAIStep<string> {
    return step.status === "waiting" ? step : { status: "done", output: textOf(step.run) };
  }

  return {
    /** Runs to the end. `approve` answers every call that needs a human. */
    async toEnd(call: FunctionCall, signal?: AbortSignal): Promise<string> {
      const input = parsed(call.arguments);
      if (input === NOT_JSON) return NOT_JSON;
      return textOf(await runToEnd(code, input, options, runOptionsFor(call, signal)));
    },

    /** Runs until the script finishes or first needs a human. */
    async start(call: FunctionCall, signal?: AbortSignal): Promise<OpenAIStep<string>> {
      const input = parsed(call.arguments);
      if (input === NOT_JSON) return { status: "done", output: NOT_JSON };
      return stepOf(await startCall(code, call.id, input, runOptionsFor(call, signal)));
    },

    async resume(
      waiting: WaitingCall,
      answer: Answer,
      signal?: AbortSignal,
    ): Promise<OpenAIStep<string>> {
      const call = { id: waiting.callId, arguments: JSON.stringify(inputOf(waiting)) };
      return stepOf(await resumeCall(code, waiting, answer, runOptionsFor(call, signal)));
    },
  };
}

/** The arguments as a value, or `NOT_JSON` when the model's text does not parse. */
function parsed(argumentsJson: string): unknown {
  try {
    return JSON.parse(argumentsJson);
  } catch {
    return NOT_JSON;
  }
}

function failure(message: string): string {
  return `Error: ${message}`;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
