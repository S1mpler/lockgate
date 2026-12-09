import type { ToolCall } from "../bridge/protocol.js";
import { type Compiler, plainJavaScript } from "../compiler/compiler.js";
import type { TraceContext } from "../descriptor/descriptor.js";
import type { Executor, RunLimits } from "../executor/executor.js";
import type { Journal, RunError } from "../journal/events.js";
import { createRecorder, type EventListener, startJournal } from "../journal/recorder.js";
import type { JSONSchema, Json } from "../json.js";
import type { Answer, Policy } from "../policy/policy.js";
import type { ToolRegistry } from "../registry/registry.js";
import { type ApiDescription, CODE_TOOL_INPUT_SCHEMA, describeCodeTool } from "./describe.js";
import { replayOf } from "./replay.js";
import { runScript } from "./run-script.js";

export interface CodeModeOptions {
  registry: ToolRegistry;
  executor: Executor;
  policy: Policy;
  /** Defaults to `plainJavaScript()`: the model is asked for JavaScript. */
  compiler?: Compiler;
  limits?: Partial<RunLimits>;
  /** Receives every event of every run as it happens. */
  onEvent?: EventListener;
  /** Replaces the default prompt of the code tool. */
  describe?: (api: ApiDescription) => string;
}

/** Per-run input from the host. None of it enters the sandbox or the journal. */
export interface RunOptions<HostContext = unknown> {
  context?: HostContext;
  signal?: AbortSignal;
  traceContext?: TraceContext;
}

/** A tool call that waits for a human, with the question the policy asks about it. */
export interface PendingCall extends ToolCall {
  /** What the policy rule asks the human, for example "Allow crm.update to make changes?". */
  prompt: string;
  /** The policy rule that asked. */
  rule: string;
}

export type CodeResult =
  | { status: "completed"; value: Json; journal: Journal }
  | { status: "failed"; error: RunError; journal: Journal }
  | { status: "suspended"; pending: PendingCall; journal: Journal };

/** The code tool, in no framework's format. */
export interface CodeTool {
  readonly name: string;
  /** The prompt the model sees. */
  readonly description: string;
  readonly inputSchema: JSONSchema;
  /** The `.d.ts` text the model sees. */
  readonly typings: string;
  execute(input: { code: string }, options?: RunOptions): Promise<CodeResult>;
  /** Continues a suspended run with a human's answer. Completed tool calls do not run again. */
  resume(journal: Journal, answer: Answer, options?: RunOptions): Promise<CodeResult>;
}

export const DEFAULT_LIMITS: RunLimits = {
  timeoutMs: 30_000,
  memoryMb: 64,
  maxToolCalls: 100,
  maxOutputBytes: 64 * 1024,
  maxLogBytes: 64 * 1024,
};

export function codeMode(options: CodeModeOptions): CodeTool {
  const { registry, executor, policy, onEvent } = options;
  const compiler = options.compiler ?? plainJavaScript();
  const describe = options.describe ?? describeCodeTool;
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const stages = { registry, executor, policy, compiler, limits };

  return {
    name: "code",
    inputSchema: CODE_TOOL_INPUT_SCHEMA,
    get typings() {
      return registry.typings();
    },
    get description() {
      return describe({ language: compiler.language, typings: registry.typings() });
    },

    execute({ code }, runOptions = {}) {
      const recorder = createRecorder(startJournal(crypto.randomUUID()), onEvent);
      recorder.record({
        type: "run.started",
        code,
        executor: executor.name,
        capabilities: executor.capabilities,
      });
      return runScript({ ...stages, code, recorder, replay: undefined, runOptions });
    },

    resume(journal, answer, runOptions = {}) {
      const replay = replayOf(journal, answer);
      const continued = { ...journal, events: [...journal.events] };
      const recorder = createRecorder(continued, onEvent);
      recorder.record({ type: "run.resumed", callId: replay.pendingCallId, answer });
      return runScript({ ...stages, code: replay.code, recorder, replay, runOptions });
    },
  };
}
