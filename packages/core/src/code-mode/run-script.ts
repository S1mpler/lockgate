import type { Compiler, Diagnostic } from "../compiler/compiler.js";
import type { Executor, RunLimits, RunResult } from "../executor/executor.js";
import type { Journal, RunError } from "../journal/events.js";
import type { Recorder } from "../journal/recorder.js";
import { byteLength, type Json, toJson } from "../json.js";
import type { Policy } from "../policy/policy.js";
import type { Quota, QuotaStore } from "../quota/quota.js";
import type { ToolRegistry } from "../registry/registry.js";
import { generateTypings } from "../typegen/typings.js";
import { artifactsIn } from "./artifacts.js";
import { excerptAround } from "./code-excerpt.js";
import type { CodeResult, RunOptions } from "./code-mode.js";
import { buildProgram } from "./program.js";
import type { Replay } from "./replay.js";
import { recordLogsUpTo } from "./sandbox-logs.js";
import { type BridgeMode, ToolBridge } from "./tool-bridge.js";

export interface ScriptRun {
  registry: ToolRegistry;
  executor: Executor;
  policy: Policy;
  quotas: readonly Quota[];
  quotaStore: QuotaStore;
  compiler: Compiler;
  limits: RunLimits;
  code: string;
  recorder: Recorder;
  replay: Replay | undefined;
  runOptions: RunOptions;
  mode: BridgeMode;
  /** How the inputs of the tools are typed for a script, and filled in when it calls them. */
  inputs: { nullableAsOptional: boolean };
  /** Whether the run's result carries what the script showed with the `show` tools. */
  hasArtifacts: boolean;
  /** How the run's value reaches the model. The default is a script's value under `maxOutputBytes`. */
  delivery?: Delivery;
}

/** The limit on what the model reads of a completed run, and what that is. */
export interface Delivery {
  maxBytes: number;
  tooLarge(size: number, maxBytes: number): string;
  /** What the model reads in place of the value. Nothing when it reads the value. */
  forModel: ((value: Json) => unknown) | undefined;
}

type ProgramRun = Omit<ScriptRun, "compiler">;

/** One pass of a script through compile, sandbox and tool bridge, recorded in the journal. */
export async function runScript(run: ScriptRun): Promise<CodeResult> {
  const { registry, compiler, code, recorder } = run;

  const checkedTypings = generateTypings(registry.list(), {
    inputs: { ...run.inputs, openEnums: compiler.checkedTypings?.openEnums === true },
  });
  const compiled = await compiler.compile(code, checkedTypings);
  if (compiled.status === "rejected") {
    recorder.record({ type: "compile.rejected", diagnostics: compiled.diagnostics });
    return fail(run, compileError(compiled.diagnostics));
  }

  const toolNames = registry.list().map((tool) => tool.name);
  return runProgram(run, buildProgram(compiled.javascript, toolNames));
}

/** Runs a ready program in the run's executor, with every tool call going through the bridge. */
export async function runProgram(run: ProgramRun, program: string): Promise<CodeResult> {
  const { registry, recorder } = run;
  const signal = run.runOptions.signal ?? new AbortController().signal;
  const toolBridge = new ToolBridge({
    registry,
    policy: run.policy,
    recorder,
    quotas: { quotas: run.quotas, store: run.quotaStore, recorder },
    maxToolCalls: run.limits.maxToolCalls,
    maxToolOutputBytes: run.limits.maxToolOutputBytes,
    signal,
    context: run.runOptions.context,
    traceContext: run.runOptions.traceContext,
    replay: run.replay,
    mode: run.mode,
    fillNullInputs: run.inputs.nullableAsOptional,
  });

  const result = await runInSandbox(run, program, toolBridge, signal);
  await toolBridge.settled();
  return conclude(run, toolBridge, result);
}

async function runInSandbox(
  run: ProgramRun,
  program: string,
  toolBridge: ToolBridge,
  signal: AbortSignal,
): Promise<RunResult> {
  try {
    return await run.executor.run({
      runId: run.recorder.journal.runId,
      startedAt: firstStartOf(run.recorder.journal),
      program,
      bridge: toolBridge.bridge,
      limits: run.limits,
      signal,
      log: recordLogsUpTo(run.recorder, run.limits.maxLogBytes),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { status: "failed", error: { message: `The sandbox stopped working: ${reason}` } };
  }
}

function firstStartOf(journal: Journal): number {
  const started = journal.events[0];
  return started === undefined ? Date.now() : Date.parse(started.at);
}

function conclude(
  run: ProgramRun,
  toolBridge: ToolBridge,
  result: RunResult,
): CodeResult | Promise<CodeResult> {
  const { recorder } = run;

  if (toolBridge.divergence !== undefined) {
    return fail(run, {
      message: `The script did not repeat its earlier steps after the pause, so it cannot continue. ${toolBridge.divergence}`,
    });
  }
  if (toolBridge.suspendedCall !== undefined) {
    return { status: "suspended", pending: toolBridge.suspendedCall, journal: recorder.journal };
  }

  switch (result.status) {
    case "failed":
      return fail(run, result.error);
    case "suspended":
      return fail(run, { message: "The sandbox paused the script, but no tool call waits." });
    case "completed":
      return complete(run, result.value, toolBridge);
  }
}

async function complete(run: ProgramRun, value: Json, toolBridge: ToolBridge): Promise<CodeResult> {
  const delivery = run.delivery ?? scriptDelivery(run.limits);
  let forModel: { modelValue?: Json };
  try {
    forModel = delivery.forModel ? { modelValue: toJson(await delivery.forModel(value)) } : {};
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return fail(run, { message: `The tool ran, but its toModel failed: ${reason}` });
  }
  const size = byteLength(forModel.modelValue ?? value);
  if (size > delivery.maxBytes) {
    return fail(run, { message: delivery.tooLarge(size, delivery.maxBytes) });
  }
  run.recorder.record(
    run.mode.kind === "dry-run"
      ? { type: "run.planned", value, changes: toolBridge.plannedChanges }
      : { type: "run.completed", value, ...forModel },
  );
  const { journal } = run.recorder;
  return {
    status: "completed",
    value,
    ...forModel,
    artifacts: run.hasArtifacts ? artifactsIn(journal) : [],
    journal,
  };
}

function scriptDelivery(limits: RunLimits): Delivery {
  return { maxBytes: limits.maxOutputBytes, tooLarge: scriptReturnedTooMuch, forModel: undefined };
}

function scriptReturnedTooMuch(size: number, limit: number): string {
  return `The script returned ${size} bytes and the limit is ${limit}. Return less: a summary, a count or only the rows that matter.`;
}

function fail(run: ProgramRun, failure: { message: string; line?: number }): CodeResult {
  const error: RunError = {
    message: failure.message,
    ...(failure.line !== undefined && {
      line: failure.line,
      codeExcerpt: excerptAround(run.code, failure.line),
    }),
  };
  run.recorder.record({ type: "run.failed", error });
  return { status: "failed", error, journal: run.recorder.journal };
}

function compileError(diagnostics: Diagnostic[]): { message: string; line?: number } {
  const problems = diagnostics.map(({ line, message }) =>
    line === undefined ? message : `line ${line}: ${message}`,
  );
  const firstLine = diagnostics.find((diagnostic) => diagnostic.line !== undefined)?.line;
  return {
    message: `The code did not compile:\n${problems.join("\n")}`,
    ...(firstLine !== undefined && { line: firstLine }),
  };
}
