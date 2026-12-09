import type { Answer, CodeTool, WaitingCall } from "@forceps/lockgate-core";
import type {
  ChatCompletionFunctionTool,
  ChatCompletionToolMessageParam,
} from "openai/resources/chat/completions";
import type { FunctionTool, ResponseInputItem } from "openai/resources/responses/responses";
import { callRunner, type OpenAIStep, type OpenAIToolOptions } from "./run-call.js";

interface HandleOptions {
  signal?: AbortSignal;
}

/** The same four operations for either API. `Call` is what the API sends, `Output` what it takes back. */
interface ToolFor<Definition, Call, Output> {
  /** Goes into `tools`. */
  readonly definition: Definition;
  /** Runs the script of one call to the end and returns the API's output for it. */
  handle(call: Call, options?: HandleOptions): Promise<Output>;
  /**
   * Like `handle`, but stops when a tool call needs a human instead of calling `approve`.
   * Store the `waiting` value, ask the person, and call `resume` in a later request.
   */
  start(call: Call, options?: HandleOptions): Promise<OpenAIStep<Output>>;
  /** Continues a waiting call with the person's answer. The script may ask again. */
  resume(
    waiting: WaitingCall,
    answer: Answer,
    options?: HandleOptions,
  ): Promise<OpenAIStep<Output>>;
}

type ResponsesCall = { call_id: string; arguments: string };
type ChatToolCall = { id: string; function: { arguments: string } };

export interface OpenAITool {
  /** For the Responses API: `function_call` items in, `function_call_output` items out. */
  readonly responses: ToolFor<FunctionTool, ResponsesCall, ResponseInputItem.FunctionCallOutput>;
  /** For the Chat Completions API: tool calls in, `tool` messages out. */
  readonly chat: ToolFor<ChatCompletionFunctionTool, ChatToolCall, ChatCompletionToolMessageParam>;
}

function responseItem(callId: string, output: string): ResponseInputItem.FunctionCallOutput {
  return { type: "function_call_output", call_id: callId, output };
}

function toolMessage(callId: string, content: string): ChatCompletionToolMessageParam {
  return { role: "tool", tool_call_id: callId, content };
}

/**
 * The lockgate code tool for the OpenAI SDK. A failed run never throws:
 * the model receives text that starts with "Error:", with the line and the code around it.
 */
export function openaiTool(code: CodeTool, options: OpenAIToolOptions = {}): OpenAITool {
  const { name, description } = code;
  const parameters = code.inputSchema as Record<string, unknown>;
  const run = callRunner(code, options);

  return {
    responses: {
      definition: { type: "function", name, description, parameters, strict: false },
      async handle(call, { signal } = {}) {
        const text = await run.toEnd({ id: call.call_id, arguments: call.arguments }, signal);
        return responseItem(call.call_id, text);
      },
      async start(call, { signal } = {}) {
        const step = await run.start({ id: call.call_id, arguments: call.arguments }, signal);
        return shaped(step, call.call_id, responseItem);
      },
      async resume(waiting, answer, { signal } = {}) {
        return shaped(await run.resume(waiting, answer, signal), waiting.callId, responseItem);
      },
    },
    chat: {
      definition: { type: "function", function: { name, description, parameters } },
      async handle(call, { signal } = {}) {
        const text = await run.toEnd({ id: call.id, arguments: call.function.arguments }, signal);
        return toolMessage(call.id, text);
      },
      async start(call, { signal } = {}) {
        const step = await run.start({ id: call.id, arguments: call.function.arguments }, signal);
        return shaped(step, call.id, toolMessage);
      },
      async resume(waiting, answer, { signal } = {}) {
        return shaped(await run.resume(waiting, answer, signal), waiting.callId, toolMessage);
      },
    },
  };
}

function shaped<Output>(
  step: OpenAIStep<string>,
  callId: string,
  shape: (callId: string, text: string) => Output,
): OpenAIStep<Output> {
  return step.status === "waiting" ? step : { status: "done", output: shape(callId, step.output) };
}
