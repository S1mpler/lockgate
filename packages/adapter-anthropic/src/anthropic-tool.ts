import type Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
import {
  type Answer,
  type Approve,
  type ApprovePlan,
  type CallStep,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  inputOf,
  type RunError,
  type RunOptions,
  resumeCall,
  runToEnd,
  startCall,
  type WaitingCall,
} from "@forceps/lockgate-core";

/** The part of a `tool_use` block the adapter reads. Both `ToolUseBlock` and `BetaToolUseBlock` fit. */
export interface ToolUse {
  id: string;
  input: unknown;
}

export interface AnthropicToolOptions<HostContext = unknown> {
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
  context?: (toolUse: ToolUse) => HostContext;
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

/** A `tool_use` block with the name of the tool it calls. */
export interface NamedToolUse extends ToolUse {
  name: string;
}

/** The code tool and the tools the model may call directly, for the Anthropic SDK. */
export interface AnthropicTools {
  /** Go into `tools` of `client.messages.create` when you write the loop yourself. */
  readonly definitions: Anthropic.Tool[];
  /** Go into `tools` of `client.beta.messages.toolRunner`, which then runs the loop for you. */
  readonly runnables: BetaRunnableTool[];
  /** Runs one `tool_use` block of any of these tools and returns the `tool_result` block for it. */
  handle(toolUse: NamedToolUse, options?: HandleOptions): Promise<Anthropic.ToolResultBlockParam>;
  /** Like `handle`, but stops when a tool call needs a human instead of calling `approve`. */
  start(toolUse: NamedToolUse, options?: HandleOptions): Promise<AnthropicStep>;
  /** Continues a waiting call of any of these tools with the person's answer. */
  resume(waiting: WaitingCall, answer: Answer, options?: HandleOptions): Promise<AnthropicStep>;
}

/** The lockgate code tool for the Anthropic SDK, for a loop of your own or for the SDK's tool runner. *
 * @deprecated Use `anthropicTools`. It has the same operations for the code tool and the direct tools together.
 */
export function anthropicTool<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: AnthropicToolOptions<HostContext> = {},
): AnthropicTool {
  return toolFor(code, options);
}

/**
 * The code tool together with every tool the model may call directly (`direct` of `codeMode`).
 * `handle` and `start` find the tool by the name in the `tool_use` block.
 */
export function anthropicTools<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: AnthropicToolOptions<HostContext> = {},
): AnthropicTools {
  const tools = new Map(
    [code, ...code.direct].map((gateTool) => [gateTool.name, toolFor(gateTool, options)]),
  );
  const unknown = (toolUse: NamedToolUse) =>
    resultBlock(toolUse.id, { failed: true, text: `No tool "${toolUse.name}".` });

  return {
    definitions: [...tools.values()].map((tool) => tool.definition),
    runnables: [...tools.values()].map((tool) => tool.runnable),
    async handle(toolUse, handleOptions) {
      return tools.get(toolUse.name)?.handle(toolUse, handleOptions) ?? unknown(toolUse);
    },
    async start(toolUse, handleOptions) {
      const tool = tools.get(toolUse.name);
      return tool
        ? tool.start(toolUse, handleOptions)
        : { status: "done", result: unknown(toolUse) };
    },
    resume: (waiting, answer, handleOptions) =>
      toolFor(code, options).resume(waiting, answer, handleOptions),
  };
}

function toolFor<HostContext>(
  code: GateTool<HostContext>,
  options: AnthropicToolOptions<HostContext>,
): AnthropicTool {
  const inputSchema = code.inputSchema as Anthropic.Tool.InputSchema;

  function runOptionsFor(toolUse: ToolUse, signal?: AbortSignal | null): RunOptions<HostContext> {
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
    const run = await runToEnd(code, toolUse.input, options, runOptionsFor(toolUse, signal));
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
      const step = await startCall(code, toolUse.id, toolUse.input, runOptionsFor(toolUse, signal));
      return stepFor(toolUse.id, step);
    },

    async resume(waiting, answer, { signal } = {}) {
      const toolUse = { id: waiting.callId, input: inputOf(waiting) };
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

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
