import {
  type Answer,
  type CodeTool,
  type FinishedRun,
  type Json,
  type RunError,
  type RunOptions,
  resumeCall,
  startCall,
  type WaitingCall,
} from "@forceps/lockgate-core";
import { type JSONSchema7, jsonSchema, type ModelMessage, type Tool, tool } from "ai";

export interface AiSdkWaitingToolOptions<HostContext = unknown> {
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: { toolCallId: string }) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/** What the tool returns to your code, not to the model, while a call waits for a person. */
export interface WaitingOutput {
  lockgateWaiting: WaitingCall;
}

type ToolResults = ReadonlyArray<{ output: unknown }>;

interface StepWithToolResults {
  toolResults: ToolResults;
}

export type AiSdkResumeStep =
  | { status: "waiting"; waiting: WaitingCall }
  /** The messages with the code tool's result filled in, ready for the next `generateText`. */
  | { status: "done"; messages: ModelMessage[] };

export interface AiSdkWaitingTool {
  /** Goes into `tools`. It stops at a tool call that needs a person instead of denying it. */
  readonly tool: Tool<{ code: string }, Json | WaitingOutput>;
  /** Goes into `stopWhen` next to your step limit, so the loop ends while a call waits. */
  readonly stopWhenWaiting: (options: { steps: ReadonlyArray<StepWithToolResults> }) => boolean;
  /** The waiting calls among a result's `toolResults`. Store them and ask the person. */
  waitingCalls(toolResults: ToolResults): WaitingCall[];
  /**
   * Continues a waiting call with the person's answer, in a later request.
   * `messages` is the conversation so far, with `response.messages` of the stopped call.
   */
  resume(
    waiting: WaitingCall,
    answer: Answer,
    messages: ModelMessage[],
    options?: { signal?: AbortSignal },
  ): Promise<AiSdkResumeStep>;
}

const WAITING_TEXT = "This call waits for a person's approval. It has not finished.";

/**
 * The lockgate code tool as a Vercel AI SDK tool, for approvals that arrive in a later request.
 * The model never sees the stored run: while a call waits, its result is a short text.
 */
export function aiSdkWaitingTool<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: AiSdkWaitingToolOptions<HostContext> = {},
): AiSdkWaitingTool {
  function runOptionsFor(
    toolCallId: string,
    signal: AbortSignal | undefined,
  ): RunOptions<HostContext> {
    return {
      ...(signal && { signal }),
      ...(options.context && { context: options.context({ toolCallId }) }),
    };
  }

  return {
    tool: tool({
      description: code.description,
      inputSchema: jsonSchema<{ code: string }>(code.inputSchema as JSONSchema7),
      async execute(input, call): Promise<Json | WaitingOutput> {
        const runOptions = runOptionsFor(call.toolCallId, call.abortSignal);
        const step = await startCall(code, call.toolCallId, input, runOptions);
        if (step.status === "waiting") return { lockgateWaiting: step.waiting };
        options.onRun?.(step.run);
        if (step.run.status === "failed") throw new Error(explain(step.run.error));
        return step.run.value;
      },
      toModelOutput: ({ output }) =>
        isWaiting(output)
          ? { type: "text", value: WAITING_TEXT }
          : { type: "json", value: output as Json },
    }),

    stopWhenWaiting: ({ steps }) =>
      steps.at(-1)?.toolResults.some((result) => isWaiting(result.output)) ?? false,

    waitingCalls: (toolResults) =>
      toolResults.flatMap((result) =>
        isWaiting(result.output) ? [result.output.lockgateWaiting] : [],
      ),

    async resume(waiting, answer, messages, { signal } = {}) {
      const runOptions = runOptionsFor(waiting.callId, signal);
      const step = await resumeCall(code, waiting, answer, runOptions);
      if (step.status === "waiting") return step;
      options.onRun?.(step.run);
      return { status: "done", messages: withResult(messages, waiting.callId, step.run) };
    },
  };
}

function isWaiting(output: unknown): output is WaitingOutput {
  return typeof output === "object" && output !== null && "lockgateWaiting" in output;
}

function withResult(messages: ModelMessage[], toolCallId: string, run: FinishedRun) {
  let replaced = false;
  const filled = messages.map((message): ModelMessage => {
    if (message.role !== "tool") return message;
    const content = message.content.map((part) => {
      if (part.type !== "tool-result" || part.toolCallId !== toolCallId) return part;
      replaced = true;
      return { ...part, output: modelOutputOf(run) };
    });
    return { ...message, content };
  });
  if (!replaced) {
    throw new Error(
      `The messages have no tool result for call "${toolCallId}". Pass the messages of the conversation that stopped at this call.`,
    );
  }
  return filled;
}

function modelOutputOf(run: FinishedRun) {
  return run.status === "completed"
    ? { type: "json" as const, value: run.value }
    : { type: "error-text" as const, value: explain(run.error) };
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
