import type Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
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

/** The part of a `tool_use` block the adapter reads. Both `ToolUseBlock` and `BetaToolUseBlock` fit. */
export interface ToolUse {
  id: string;
  input: unknown;
}

export interface AnthropicToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied. `start` and `resume` do not use it.
   */
  approve?: Approve;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (toolUse: ToolUse) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/** One step of a call that may wait for a human across requests. */
export type AnthropicStep =
  | { status: "done"; result: Anthropic.ToolResultBlockParam }
  | { status: "waiting"; waiting: WaitingCall };

interface HandleOptions {
  signal?: AbortSignal;
}

export interface AnthropicTool {
  /** Goes into `tools` of `client.messages.create` when you write the loop yourself. */
  readonly definition: Anthropic.Tool;
  /**
   * Runs the script of one `tool_use` block and returns the `tool_result` block for it.
   * A failed run comes back with `is_error: true`; this function does not throw for it.
   */
  handle(toolUse: ToolUse, options?: HandleOptions): Promise<Anthropic.ToolResultBlockParam>;
  /**
   * Like `handle`, but stops when a tool call needs a human instead of calling `approve`.
   * Store the `waiting` value, ask the person, and call `resume` in a later request.
   */
  start(toolUse: ToolUse, options?: HandleOptions): Promise<AnthropicStep>;
  /** Continues a waiting call with the person's answer. The script may ask again. */
  resume(waiting: WaitingCall, answer: Answer, options?: HandleOptions): Promise<AnthropicStep>;
  /** Goes into `tools` of `client.beta.messages.toolRunner`, which then runs the loop for you. */
  readonly runnable: BetaRunnableTool;
}

interface Outcome {
  failed: boolean;
  text: string;
}

const NO_CODE: Outcome = { failed: true, text: 'The input needs a "code" string.' };

/** The lockgate code tool for the Anthropic SDK, for a loop of your own or for the SDK's tool runner. */
export function anthropicTool(code: CodeTool, options: AnthropicToolOptions = {}): AnthropicTool {
  const inputSchema = code.inputSchema as Anthropic.Tool.InputSchema;

  function runOptionsFor(toolUse: ToolUse, signal?: AbortSignal | null): RunOptions {
    return {
      ...(signal && { signal }),
      ...(options.context && { context: options.context(toolUse) }),
    };
  }

  function outcomeOf(run: FinishedRun): Outcome {
    options.onRun?.(run);
    return run.status === "completed"
      ? { failed: false, text: JSON.stringify(run.value) }
      : { failed: true, text: explain(run.error) };
  }

  async function runToTheEnd(toolUse: ToolUse, signal?: AbortSignal | null): Promise<Outcome> {
    const script = scriptIn(toolUse.input);
    if (script === undefined) return NO_CODE;
    const run = await runToEnd(code, script, options.approve, runOptionsFor(toolUse, signal));
    return outcomeOf(run);
  }

  function stepFor(toolUseId: string, step: CallStep): AnthropicStep {
    return step.status === "waiting"
      ? step
      : { status: "done", result: resultBlock(toolUseId, outcomeOf(step.run)) };
  }

  return {
    definition: { name: code.name, description: code.description, input_schema: inputSchema },

    async handle(toolUse, { signal } = {}) {
      return resultBlock(toolUse.id, await runToTheEnd(toolUse, signal));
    },

    async start(toolUse, { signal } = {}) {
      const script = scriptIn(toolUse.input);
      if (script === undefined) return { status: "done", result: resultBlock(toolUse.id, NO_CODE) };
      const step = await startCall(code, toolUse.id, script, runOptionsFor(toolUse, signal));
      return stepFor(toolUse.id, step);
    },

    async resume(waiting, answer, { signal } = {}) {
      const toolUse = { id: waiting.callId, input: { code: scriptOf(waiting) } };
      const step = await resumeCall(code, waiting, answer, runOptionsFor(toolUse, signal));
      return stepFor(waiting.callId, step);
    },

    runnable: betaTool({
      name: code.name,
      description: code.description,
      inputSchema: inputSchema as { type: "object" },
      async run(input, call) {
        const outcome = await runToTheEnd({ id: call?.toolUse.id ?? "", input }, call?.signal);
        if (outcome.failed) throw new ToolError(outcome.text);
        return outcome.text;
      },
    }),
  };
}

function resultBlock(toolUseId: string, outcome: Outcome): Anthropic.ToolResultBlockParam {
  return {
    type: "tool_result",
    tool_use_id: toolUseId,
    content: outcome.text,
    ...(outcome.failed && { is_error: true }),
  };
}

function scriptIn(input: unknown): string | undefined {
  const code = (input as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
