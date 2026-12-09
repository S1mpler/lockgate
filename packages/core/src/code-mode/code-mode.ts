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
import { type Replay, replayOf } from "./replay.js";
import { PROCESS_RESUME_LEDGER, type ResumeLedger } from "./resume-ledger.js";
import { runScript } from "./run-script.js";
import {
  namespacesOf,
  SEARCH_TOOL_NAME,
  searchToolTypings,
  withSearchTool,
} from "./search-tools.js";

export interface CodeModeOptions {
  registry: ToolRegistry;
  executor: Executor;
  policy: Policy;
  /** Defaults to `plainJavaScript()`: the model is asked for JavaScript. */
  compiler?: Compiler;
  limits?: Partial<RunLimits>;
  /** Receives every event of every run as it happens. */
  onEvent?: EventListener;
  /**
   * How much of the API the prompt shows. `"full"`, the default, shows every tool's types.
   * `"search"` shows only the namespaces and a `searchTools` function the script calls
   * to read the types it needs. Use it when the full API is too large for the prompt.
   */
  api?: "full" | "search";
  /** Replaces the default prompt of the code tool. */
  describe?: (api: ApiDescription) => string;
  /**
   * Remembers resumed pauses, so resuming the same waiting call twice is refused
   * instead of running the approved tool twice. The default remembers them in this
   * process only. Give a shared ledger when several processes resume runs.
   */
  resumes?: ResumeLedger;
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
  /**
   * Continues a suspended run with a human's answer. Completed tool calls do not run again.
   * Each pause can be resumed once: a second resume of the same journal is refused.
   */
  resume(journal: Journal, answer: Answer, options?: RunOptions): Promise<CodeResult>;
}

export const DEFAULT_LIMITS: RunLimits = {
  timeoutMs: 30_000,
  memoryMb: 64,
  maxToolCalls: 100,
  maxOutputBytes: 64 * 1024,
  maxLogBytes: 64 * 1024,
  maxToolOutputBytes: 1024 * 1024,
};

export function codeMode(options: CodeModeOptions): CodeTool {
  const { executor, policy, onEvent } = options;
  const isSearch = options.api === "search";
  const registry = isSearch ? withSearchTool(options.registry) : options.registry;
  const resumes = options.resumes ?? PROCESS_RESUME_LEDGER;
  const compiler = options.compiler ?? plainJavaScript();
  const describe = options.describe ?? describeCodeTool;
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const stages = { registry, executor, policy, compiler, limits };
  const describeApi = () => describeApiOf(registry, options.registry, compiler.language, isSearch);

  return {
    name: "code",
    inputSchema: CODE_TOOL_INPUT_SCHEMA,
    get typings() {
      return describeApi().typings;
    },
    get description() {
      return describe(describeApi());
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
      return claimPause(resumes, replay, journal.runId).then(() =>
        continueRun(journal, replay, runOptions),
      );
    },
  };

  function continueRun(journal: Journal, replay: Replay, runOptions: RunOptions) {
    const continued = { ...journal, events: [...journal.events] };
    const recorder = createRecorder(continued, onEvent);
    recorder.record({ type: "run.resumed", callId: replay.pendingCallId, answer: replay.answer });
    return runScript({ ...stages, code: replay.code, recorder, replay, runOptions });
  }
}

function describeApiOf(
  registry: ToolRegistry,
  hostRegistry: ToolRegistry,
  language: Compiler["language"],
  isSearch: boolean,
): ApiDescription {
  if (!isSearch) return { kind: "full", language, typings: registry.typings() };
  const hostTools = registry.list().filter((tool) => tool.name !== SEARCH_TOOL_NAME);
  return {
    kind: "search",
    language,
    typings: searchToolTypings(hostRegistry),
    toolCount: hostTools.length,
    namespaces: namespacesOf(hostTools),
  };
}

async function claimPause(resumes: ResumeLedger, replay: Replay, runId: string): Promise<void> {
  if (await resumes.claim(replay.pauseId)) return;
  throw new Error(
    `The call ${replay.pendingCallId} of run ${runId} was already resumed. Resuming it again would repeat what the human answered.`,
  );
}
