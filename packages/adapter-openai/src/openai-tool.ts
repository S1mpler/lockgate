import type { Answer, CodeTool, GateTool, WaitingCall } from "@forceps/lockgate-core";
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
 *
 * @deprecated Use `openaiTools`. It has the same operations for the code tool and the direct tools together.
 */
export function openaiTool<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: OpenAIToolOptions<HostContext> = {},
): OpenAITool {
  return toolFor(code, options);
}

/** The same operations for a set of tools. `handle` and `start` find the tool by the name in the call. */
interface ToolsFor<Definition, Call, Output>
  extends Omit<ToolFor<Definition, Call, Output>, "definition"> {
  /** Go into `tools`. */
  readonly definitions: Definition[];
}

type NamedResponsesCall = ResponsesCall & { name: string };
type NamedChatToolCall = { id: string; function: { name: string; arguments: string } };

/** The code tool and the tools the model may call directly, for the OpenAI SDK. */
export interface OpenAITools {
  readonly responses: ToolsFor<
    FunctionTool,
    NamedResponsesCall,
    ResponseInputItem.FunctionCallOutput
  >;
  readonly chat: ToolsFor<
    ChatCompletionFunctionTool,
    NamedChatToolCall,
    ChatCompletionToolMessageParam
  >;
}

/**
 * The code tool together with every tool the model may call directly (`direct` of `codeMode`),
 * for the Responses and the Chat Completions API.
 */
export function openaiTools<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: OpenAIToolOptions<HostContext> = {},
): OpenAITools {
  const tools = new Map(
    [code, ...code.direct].map((gateTool) => [gateTool.name, toolFor(gateTool, options)]),
  );
  const all = [...tools.values()];
  const resumer = toolFor(code, options);

  return {
    responses: together(
      all.map((tool) => tool.responses),
      (call) => tools.get(call.name)?.responses,
      (call) => responseItem(call.call_id, noTool(call.name)),
      resumer.responses.resume,
    ),
    chat: together(
      all.map((tool) => tool.chat),
      (call) => tools.get(call.function.name)?.chat,
      (call) => toolMessage(call.id, noTool(call.function.name)),
      resumer.chat.resume,
    ),
  };
}

function together<Definition, Call, NamedCall extends Call, Output>(
  tools: Array<ToolFor<Definition, Call, Output>>,
  toolOf: (call: NamedCall) => ToolFor<Definition, Call, Output> | undefined,
  unknown: (call: NamedCall) => Output,
  resume: ToolFor<Definition, Call, Output>["resume"],
): ToolsFor<Definition, NamedCall, Output> {
  return {
    definitions: tools.map((tool) => tool.definition),
    async handle(call, handleOptions) {
      return toolOf(call)?.handle(call, handleOptions) ?? unknown(call);
    },
    async start(call, handleOptions) {
      return toolOf(call)?.start(call, handleOptions) ?? { status: "done", output: unknown(call) };
    },
    resume,
  };
}

function noTool(name: string): string {
  return `Error: No tool "${name}".`;
}

function toolFor<HostContext>(
  code: GateTool<HostContext>,
  options: OpenAIToolOptions<HostContext>,
): OpenAITool {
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
