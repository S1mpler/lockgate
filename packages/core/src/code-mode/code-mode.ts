import type { BridgeRequest, ToolCall } from "../bridge/protocol.js";
import { type Compiler, plainJavaScript } from "../compiler/compiler.js";
import type { ToolDescriptor, TraceContext } from "../descriptor/descriptor.js";
import type { Executor, RunLimits } from "../executor/executor.js";
import type { Journal, RunError } from "../journal/events.js";
import { labelsField } from "../journal/labels.js";
import {
  createRecorder,
  type EventListener,
  type Recorder,
  startJournal,
} from "../journal/recorder.js";
import type { JSONSchema, Json } from "../json.js";
import { toJson } from "../json.js";
import {
  type Plan,
  PlanApprovals,
  type PlannedChange,
  type PlanResult,
  plannedRunOf,
} from "../plan/plan.js";
import type { Answer, Policy } from "../policy/policy.js";
import { PROCESS_QUOTA_STORE } from "../quota/in-memory-quota-store.js";
import { type Quota, type QuotaStore, validateQuotas } from "../quota/quota.js";
import type { ToolRegistry } from "../registry/registry.js";
import { API_NAME } from "../typegen/typings.js";
import { describeApi } from "./api-description.js";
import { type Artifact, type ArtifactDefinition, showTools, withShowTools } from "./artifacts.js";
import { type ApiDescription, CODE_TOOL_INPUT_SCHEMA, describeCodeTool } from "./describe.js";
import { directCall, isDirectCall, scriptOfCall } from "./direct-call.js";
import { type DirectSelection, modelNameOf, selectDirect } from "./direct-tools.js";
import { type Replay, replayOf } from "./replay.js";
import { PROCESS_RESUME_LEDGER, type ResumeLedger } from "./resume-ledger.js";
import { type Delivery, runProgram, runScript } from "./run-script.js";
import { withSearchTool } from "./search-tools.js";
import type { BridgeMode } from "./tool-bridge.js";

/**
 * `HostContext` is what the host passes to each run as `context`: the user, the tenant, the session.
 * Give it once, `codeMode<Session>({ ... })`, and policy rules, `execute`, `resume`
 * and the adapters' `context` functions all see that type.
 */
export interface CodeModeOptions<HostContext = unknown> {
  registry: ToolRegistry;
  executor: Executor;
  policy: Policy<HostContext>;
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
  /**
   * The tools the model may also call directly, each as a tool of its own next to the code tool:
   * `"all"`, names of tools and namespaces, or a function that picks. The model then makes
   * a single call directly and writes code for the rest. A direct call passes the same policy
   * and is recorded in the same journal. Adapters take them from `direct` of the code tool.
   */
  direct?: DirectSelection;
  /**
   * Names the definition the model already has of a tool's input, when the host gives the
   * model that tool on its own, outside lockgate: `(tool) => "search_positions"`. The prompt
   * then says "The tool search_positions, with the same input" in place of the description
   * and the input type, and still shows the result type. Return nothing for a tool the model
   * knows only from the code tool. A tool in `direct` needs no entry here.
   */
  inputsDefinedBy?: (tool: ToolDescriptor) => string | undefined;
  /**
   * Lets a script leave out a required property that may be `null`, and gives the tool `null`
   * for it. Use it with schemas written for strict providers, where every property is required
   * and `null` means "not used": a script then names only the properties it uses.
   * The journal and the policy see the input with the nulls filled in.
   */
  nullableAsOptional?: boolean;
  /**
   * What a script can put in front of the user without passing it through the model, by name:
   * `{ table: { description, schema } }` gives the script `codemode.show.table(value)`.
   * The host reads what a run showed from `artifacts` of its result and renders it.
   * Each is a call to the tool `show.<name>`, which reads: the default policy allows it,
   * and a policy that lists the tools it allows must list `show.*`.
   */
  artifacts?: Record<string, ArtifactDefinition>;
  /** Replaces the default prompt of the code tool. */
  describe?: (api: ApiDescription) => string;
  /**
   * Remembers resumed pauses, so resuming the same waiting call twice is refused
   * instead of running the approved tool twice. The default remembers them in this
   * process only. Give a shared ledger when several processes resume runs.
   */
  resumes?: ResumeLedger;
  /**
   * Limits that hold across runs, such as 1000 calls per tenant per day. Each tool call the
   * policy allows is charged to every quota that counts it, before the tool runs. A call
   * past a quota fails, and the script receives when the quota resets.
   */
  quotas?: Quota<HostContext>[];
  /**
   * Where quotas keep their counts. The default keeps them in this process's memory.
   * Give a shared store when several processes serve the same tenants.
   */
  quotaStore?: QuotaStore;
}

/** Per-run input from the host. None of it enters the sandbox; only `labels` and the approved plan's id enter the journal. */
export interface RunOptions<HostContext = unknown> {
  context?: HostContext;
  signal?: AbortSignal;
  traceContext?: TraceContext;
  /**
   * A plan from `code.plan` that a person approved. Each change in it runs once without asking,
   * when the policy would ask. A call that is not in the plan is decided by the policy as usual,
   * and a denial stays a denial. Pass it again to `resume`.
   */
  approvedPlan?: Plan;
  /**
   * Labels of data the model has already seen, for data-flow rules: for example the labels of
   * an earlier run in the conversation, `labelsOf(earlier.journal)`, or `"untrusted"` when the
   * conversation holds text anyone can write. Every call in the run starts with them in
   * `labelsSeen`. A resumed run keeps the labels it started with and ignores these.
   */
  labels?: readonly string[];
}

/** Per-run input for a dry run. */
export type PlanOptions<HostContext = unknown> = Omit<RunOptions<HostContext>, "approvedPlan">;

/** A tool call that waits for a human, with the question the policy asks about it. */
export interface PendingCall extends ToolCall {
  /** What the policy rule asks the human, for example "Allow crm.update to make changes?". */
  prompt: string;
  /** The policy rule that asked. */
  rule: string;
}

export type CodeResult =
  | {
      status: "completed";
      /** What the script returned, or the whole output of a tool called directly. */
      value: Json;
      /**
       * What the model reads in place of `value`: the `toModel` of a tool called directly.
       * Not there when the model reads `value`. `modelValueOf` gives the one to send.
       */
      modelValue?: Json;
      /** What the script showed the user, in order. Empty unless `codeMode` got `artifacts`. */
      artifacts: Artifact[];
      journal: Journal;
    }
  | { status: "failed"; error: RunError; journal: Journal }
  | { status: "suspended"; pending: PendingCall; journal: Journal };

/** A tool the model calls through lockgate, in no framework's format: the code tool, or one tool called directly. */
export interface GateTool<HostContext = unknown> {
  readonly name: string;
  /** What the model reads about the tool. */
  readonly description: string;
  readonly inputSchema: JSONSchema;
  /** Runs one call with the input as the model sent it. Input that does not fit gives a failed run. */
  run(input: unknown, options?: RunOptions<HostContext>): Promise<CodeResult>;
  /**
   * Continues a suspended run with a human's answer. Completed tool calls do not run again.
   * Each pause can be resumed once: a second resume of the same journal gives a failed run
   * and does not run the approved call again.
   */
  resume(journal: Journal, answer: Answer, options?: RunOptions<HostContext>): Promise<CodeResult>;
}

/** One of the host's tools as the model calls it directly. */
export interface DirectTool<HostContext = unknown> extends GateTool<HostContext> {
  /** The tool's name in the registry, such as "billing.listInvoices". The model calls it "billing_listInvoices". */
  readonly tool: string;
  /**
   * What the model reads of a completed call's value: the tool's `toModel` of it, or the value
   * itself. For an adapter whose framework asks for the model's view apart from the run.
   */
  forModel(value: Json, input: unknown): Promise<Json>;
}

/** The code tool, in no framework's format. */
export interface CodeTool<HostContext = unknown> extends GateTool<HostContext> {
  /** The `.d.ts` text the model sees. */
  readonly typings: string;
  /** The tools the model may also call directly. Empty unless `codeMode` got `direct`. */
  readonly direct: readonly DirectTool<HostContext>[];
  /**
   * Names of the tools that declare no output. A script reads their result as `any`, so the
   * type check cannot catch a wrong property name before the run. Give them an `output` schema.
   */
  readonly untypedTools: readonly string[];
  execute(input: { code: string }, options?: RunOptions<HostContext>): Promise<CodeResult>;
  /**
   * Dry-runs a script: reads run, writes are simulated with the tool's `simulate`, and the
   * writes are collected as a plan. Show the plan to a person, then `execute` the same script
   * with `approvedPlan` to make exactly those changes without asking about each one.
   */
  plan(input: { code: string }, options?: PlanOptions<HostContext>): Promise<PlanResult>;
  /**
   * Answers the plan of a dry run, given its journal. `allow` runs the same script for real
   * with the plan approved. `deny` makes no change and fails the dry run with the reason,
   * for the model to read. Each plan can be answered once, like a pause.
   */
  applyPlan(
    journal: Journal,
    answer: Answer,
    options?: PlanOptions<HostContext>,
  ): Promise<CodeResult>;
  /**
   * Closes every source of the registry, such as the connections to MCP servers.
   * Call it when the host is done with the code tool, so the process can exit.
   */
  close(): Promise<void>;
}

export const DEFAULT_LIMITS: RunLimits = {
  timeoutMs: 30_000,
  memoryMb: 64,
  maxToolCalls: 100,
  maxOutputBytes: 64 * 1024,
  maxDirectOutputBytes: 64 * 1024,
  maxLogBytes: 64 * 1024,
  maxToolOutputBytes: 1024 * 1024,
};

export function codeMode<HostContext = unknown>(
  options: CodeModeOptions<HostContext>,
): CodeTool<HostContext> {
  const { executor, policy, onEvent } = options;
  const isSearch = options.api === "search";
  const inputs = { nullableAsOptional: options.nullableAsOptional === true };
  const artifactTools = showTools(options.artifacts ?? {});
  const hasArtifacts = artifactTools.length > 0;
  const withArtifacts = hasArtifacts
    ? withShowTools(options.registry, artifactTools)
    : options.registry;
  const registry = isSearch ? withSearchTool(withArtifacts, inputs) : withArtifacts;
  const resumes = options.resumes ?? PROCESS_RESUME_LEDGER;
  const compiler = options.compiler ?? plainJavaScript();
  const describe = options.describe ?? describeCodeTool;
  const scriptLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const limits = {
    ...scriptLimits,
    maxDirectOutputBytes: options.limits?.maxDirectOutputBytes ?? scriptLimits.maxOutputBytes,
  };
  const quotas = (options.quotas ?? []) as Quota[];
  validateQuotas(quotas);
  const quotaStore = options.quotaStore ?? PROCESS_QUOTA_STORE;
  const stages = {
    registry,
    executor,
    policy: policy as Policy,
    quotas,
    quotaStore,
    compiler,
    limits,
    inputs,
    hasArtifacts,
  };
  const directDescriptors = () => selectDirect(options.registry.list(), options.direct, NAME);
  const api = () =>
    describeApi({
      hostRegistry: options.registry,
      language: compiler.language,
      isSearch,
      direct: directDescriptors(),
      showTools: artifactTools,
      inputsDefinedBy: options.inputsDefinedBy,
      inputs,
    });
  const newRecorder = () => createRecorder(startJournal(crypto.randomUUID()), onEvent);

  const code: CodeTool<HostContext> = {
    name: NAME,
    inputSchema: CODE_TOOL_INPUT_SCHEMA,
    get typings() {
      return api().typings;
    },
    get description() {
      return describe(api());
    },
    get direct() {
      return directDescriptors().map(directTool);
    },
    get untypedTools() {
      return options.registry
        .list()
        .filter((tool) => tool.output === undefined)
        .map((tool) => tool.name);
    },

    async run(input, runOptions) {
      const script = (input as { code?: unknown } | null)?.code;
      if (typeof script === "string") return code.execute({ code: script }, runOptions);
      return refuse(newRecorder(), 'The input needs a "code" string.');
    },

    execute({ code: script }, runOptions = {}) {
      const recorder = startScript(script, runOptions);
      const { approvedPlan } = runOptions;
      if (approvedPlan !== undefined) {
        recorder.record({
          type: "plan.applied",
          planRunId: approvedPlan.runId,
          changes: approvedPlan.changes.length,
        });
      }
      const mode = runMode(runOptions);
      return runScript({ ...stages, code: script, recorder, replay: undefined, runOptions, mode });
    },

    async plan({ code: script }, runOptions = {}) {
      const recorder = startScript(script, runOptions);
      const mode = { kind: "dry-run" } as const;
      const result = await runScript({
        ...stages,
        code: script,
        recorder,
        replay: undefined,
        runOptions,
        mode,
      });
      return planResultOf(result);
    },

    async applyPlan(journal, answer, runOptions = {}) {
      const { code: script, plan } = plannedRunOf(journal);
      const continued = createRecorder({ ...journal, events: [...journal.events] }, onEvent);
      if (!(await resumes.claim(`${journal.runId}/plan`))) {
        return refuse(
          continued,
          `The plan of run ${journal.runId} was already answered. Answering it again would repeat its changes.`,
        );
      }
      if (answer.kind === "deny") {
        return refuse(continued, `The person did not approve the plan: ${answer.reason}`);
      }
      return code.execute({ code: script }, { ...runOptions, approvedPlan: plan });
    },

    async resume(journal, answer, runOptions = {}) {
      const replay = replayOf(journal, answer);
      if (!(await resumes.claim(replay.pauseId))) {
        return refuseRepeatedResume(journal, replay, onEvent);
      }
      return continueRun(journal, replay, runOptions);
    },

    close: () => options.registry.close(),
  };
  return code;

  function startScript(script: string, runOptions: PlanOptions<HostContext>): Recorder {
    const recorder = newRecorder();
    recorder.record({
      type: "run.started",
      code: script,
      executor: executor.name,
      capabilities: executor.capabilities,
      ...labelsField(runOptions.labels ?? []),
    });
    return recorder;
  }

  function directTool(tool: ToolDescriptor): DirectTool<HostContext> {
    return {
      name: modelNameOf(tool.name),
      tool: tool.name,
      description: tool.description,
      inputSchema: tool.input,
      resume: code.resume,
      forModel: async (value, input) =>
        tool.toModel ? toJson(await tool.toModel(value, toJson(input ?? {}))) : value,
      async run(input, runOptions = {}) {
        const request = { tool: tool.name, input: toJson(input ?? {}) };
        const recorder = newRecorder();
        const call = directCall(request);
        recorder.record({
          type: "run.started",
          code: scriptOfCall(request),
          executor: call.name,
          capabilities: call.capabilities,
          ...labelsField(runOptions.labels ?? []),
        });
        return callDirectly(request, recorder, undefined, runOptions);
      },
    };
  }

  function callDirectly(
    request: BridgeRequest,
    recorder: Recorder,
    replay: Replay | undefined,
    runOptions: RunOptions<HostContext>,
  ) {
    return runProgram(
      {
        ...stages,
        executor: directCall(request),
        code: scriptOfCall(request),
        recorder,
        replay,
        runOptions,
        mode: runMode(runOptions),
        delivery: deliveryOfDirectCall(request, registry.get(request.tool), limits),
      },
      NO_PROGRAM,
    );
  }

  function continueRun(journal: Journal, replay: Replay, runOptions: RunOptions<HostContext>) {
    const continued = { ...journal, events: [...journal.events] };
    const recorder = createRecorder(continued, onEvent);
    recorder.record({ type: "run.resumed", callId: replay.pendingCallId, answer: replay.answer });
    const directRequest = isDirectCall(journal)
      ? replay.requests.get(replay.pendingCallId)
      : undefined;
    return directRequest
      ? callDirectly(directRequest, recorder, replay, runOptions)
      : runScript({
          ...stages,
          code: replay.code,
          recorder,
          replay,
          runOptions,
          mode: runMode(runOptions),
        });
  }
}

function runMode(runOptions: RunOptions<unknown>): BridgeMode {
  const { approvedPlan } = runOptions;
  return { kind: "run", approvals: approvedPlan && new PlanApprovals(approvedPlan) };
}

function planResultOf(result: CodeResult): PlanResult {
  switch (result.status) {
    case "failed":
      return result;
    case "suspended":
      return {
        status: "failed",
        error: { message: "The dry run stopped for a person, and a dry run asks nobody." },
        journal: result.journal,
      };
    case "completed":
      return {
        status: "planned",
        value: result.value,
        plan: { runId: result.journal.runId, changes: plannedChangesOf(result.journal) },
        journal: result.journal,
      };
  }
}

function plannedChangesOf(journal: Journal): PlannedChange[] {
  const planned = journal.events.findLast((event) => event.type === "run.planned");
  return planned?.changes ?? [];
}

const NAME = "code";

/** A direct call runs no program: its executor makes the one call itself. */
const NO_PROGRAM = "";

function refuse(recorder: Recorder, message: string): CodeResult {
  const error = { message };
  recorder.record({ type: "run.failed", error });
  return { status: "failed", error, journal: recorder.journal };
}

/** The model reads the tool's `toModel` of the output when it has one, under the limit for direct calls. */
function deliveryOfDirectCall(
  request: BridgeRequest,
  tool: ToolDescriptor | undefined,
  limits: RunLimits,
): Delivery {
  const { toModel } = tool ?? {};
  return {
    maxBytes: limits.maxDirectOutputBytes,
    tooLarge: (size, limit) =>
      `${request.tool} ran and returned ${size} bytes, and a direct call may return ${limit}. Use the ${NAME} tool for this: call ${API_NAME}.${request.tool} there and return only the part you need.`,
    forModel: toModel && ((value) => toModel(value, request.input)),
  };
}

function refuseRepeatedResume(
  journal: Journal,
  replay: Replay,
  onEvent: EventListener | undefined,
): CodeResult {
  const recorder = createRecorder({ ...journal, events: [...journal.events] }, onEvent);
  return refuse(
    recorder,
    `The call ${replay.pendingCallId} of run ${journal.runId} was already resumed. Resuming it again would repeat what the human answered.`,
  );
}
