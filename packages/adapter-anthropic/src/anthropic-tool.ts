import type Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
import {
  type Approve,
  type CodeTool,
  type FinishedRun,
  type RunError,
  runToEnd,
} from "@lockgate/core";

/** The part of a `tool_use` block the adapter reads. Both `ToolUseBlock` and `BetaToolUseBlock` fit. */
export interface ToolUse {
  id: string;
  input: unknown;
}

export interface AnthropicToolOptions {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (toolUse: ToolUse) => unknown;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

export interface AnthropicTool {
  /** Goes into `tools` of `client.messages.create` when you write the loop yourself. */
  readonly definition: Anthropic.Tool;
  /**
   * Runs the script of one `tool_use` block and returns the `tool_result` block for it.
   * A failed run comes back with `is_error: true`; this function does not throw for it.
   */
  handle(
    toolUse: ToolUse,
    options?: { signal?: AbortSignal },
  ): Promise<Anthropic.ToolResultBlockParam>;
  /** Goes into `tools` of `client.beta.messages.toolRunner`, which then runs the loop for you. */
  readonly runnable: BetaRunnableTool;
}

type Outcome = { failed: false; text: string } | { failed: true; text: string };

/** The lockgate code tool for the Anthropic SDK, for a loop of your own or for the SDK's tool runner. */
export function anthropicTool(code: CodeTool, options: AnthropicToolOptions = {}): AnthropicTool {
  const inputSchema = code.inputSchema as Anthropic.Tool.InputSchema;

  async function run(toolUse: ToolUse, signal?: AbortSignal | null): Promise<Outcome> {
    const script = scriptOf(toolUse.input);
    if (script === undefined) return { failed: true, text: 'The input needs a "code" string.' };

    const finished = await runToEnd(code, script, options.approve, {
      ...(signal && { signal }),
      ...(options.context && { context: options.context(toolUse) }),
    });
    options.onRun?.(finished);
    return finished.status === "completed"
      ? { failed: false, text: JSON.stringify(finished.value) }
      : { failed: true, text: explain(finished.error) };
  }

  return {
    definition: { name: code.name, description: code.description, input_schema: inputSchema },

    async handle(toolUse, { signal } = {}) {
      const outcome = await run(toolUse, signal);
      return {
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: outcome.text,
        ...(outcome.failed && { is_error: true }),
      };
    },

    runnable: betaTool({
      name: code.name,
      description: code.description,
      inputSchema: inputSchema as { type: "object" },
      async run(input, call) {
        const outcome = await run({ id: call?.toolUse.id ?? "", input }, call?.signal);
        if (outcome.failed) throw new ToolError(outcome.text);
        return outcome.text;
      },
    }),
  };
}

function scriptOf(input: unknown): string | undefined {
  const code = (input as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
