import type { CodeTool } from "@lockgate/core";
import type {
  ChatCompletionFunctionTool,
  ChatCompletionToolMessageParam,
} from "openai/resources/chat/completions";
import type { FunctionTool, ResponseInputItem } from "openai/resources/responses/responses";
import { type OpenAIToolOptions, outputOf } from "./run-call.js";

interface HandleOptions {
  signal?: AbortSignal;
}

export interface OpenAITool {
  /** For the Responses API: `client.responses.create`. */
  readonly responses: {
    /** Goes into `tools`. */
    readonly definition: FunctionTool;
    /** Runs the script of one `function_call` item and returns the `function_call_output` item for it. */
    handle(
      call: { call_id: string; arguments: string },
      options?: HandleOptions,
    ): Promise<ResponseInputItem.FunctionCallOutput>;
  };
  /** For the Chat Completions API: `client.chat.completions.create`. */
  readonly chat: {
    /** Goes into `tools`. */
    readonly definition: ChatCompletionFunctionTool;
    /** Runs the script of one tool call and returns the `tool` message for it. */
    handle(
      toolCall: { id: string; function: { arguments: string } },
      options?: HandleOptions,
    ): Promise<ChatCompletionToolMessageParam>;
  };
}

/**
 * The lockgate code tool for the OpenAI SDK. `handle` never throws for a failed run:
 * the model receives text that starts with "Error:", with the line and the code around it.
 */
export function openaiTool(code: CodeTool, options: OpenAIToolOptions = {}): OpenAITool {
  const { name, description } = code;
  const parameters = code.inputSchema as Record<string, unknown>;

  return {
    responses: {
      definition: { type: "function", name, description, parameters, strict: false },
      async handle(call, { signal } = {}) {
        const output = await outputOf(
          code,
          { id: call.call_id, arguments: call.arguments },
          options,
          signal,
        );
        return { type: "function_call_output", call_id: call.call_id, output };
      },
    },
    chat: {
      definition: { type: "function", function: { name, description, parameters } },
      async handle(toolCall, { signal } = {}) {
        const content = await outputOf(
          code,
          { id: toolCall.id, arguments: toolCall.function.arguments },
          options,
          signal,
        );
        return { role: "tool", tool_call_id: toolCall.id, content };
      },
    },
  };
}
