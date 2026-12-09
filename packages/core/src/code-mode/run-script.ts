import type { Compiler, Diagnostic } from "../compiler/compiler.js";
import type { Executor, RunLimits, RunResult } from "../executor/executor.js";
import type { Journal, RunError } from "../journal/events.js";
import type { Recorder } from "../journal/recorder.js";
import { byteLength, type Json } from "../json.js";
import type { Policy } from "../policy/policy.js";
import type { ToolRegistry } from "../registry/registry.js";
import { excerptAround } from "./code-excerpt.js";
import type { CodeResult, RunOptions } from "./code-mode.js";
import { buildProgram } from "./program.js";
import type { Replay } from "./replay.js";
import { recordLogsUpTo } from "./sandbox-logs.js";
import { ToolBridge } from "./tool-bridge.js";

export interface ScriptRun {
  registry: ToolRegistry;
  executor: Executor;
  policy: Policy;
  compiler: Compiler;
  limits: RunLimits;
  code: string;
  recorder: Recorder;
  replay: Replay | undefined;
  runOptions: RunOptions;
}

/** One pass of a script through compile, sandbox and tool bridge, recorded in the journal. */
export async function runScript(run: ScriptRun): Promise<CodeResult> {
  const { registry, compiler, code, recorder } = run;

  const compiled = await compiler.compile(code, registry.typings());
  if (compiled.status === "rejected") {
    recorder.record({ type: "compile.rejected", diagnostics: compiled.diagnostics });
    return fail(run, compileError(compiled.diagnostics));
  }

  const toolNames = registry.list().map((tool) => tool.name);
  const program = buildProgram(compiled.javascript, toolNames);
  const signal = run.runOptions.signal ?? new AbortController().signal;
  const toolBridge = new ToolBridge({
    registry,
    policy: run.policy,
    recorder,
    maxToolCalls: run.limits.maxToolCalls,
    maxToolOutputBytes: run.limits.maxToolOutputBytes,
    signal,
    context: run.runOptions.context,
    traceContext: run.runOptions.traceContext,
    replay: run.replay,
  });

  const result = await runInSandbox(run, program, toolBridge, signal);
  await toolBridge.settled();
  return conclude(run, toolBridge, result);
}

async function runInSandbox(
  run: ScriptRun,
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

function conclude(run: ScriptRun, toolBridge: ToolBridge, result: RunResult): CodeResult {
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
      return complete(run, result.value);
  }
}

function complete(run: ScriptRun, value: Json): CodeResult {
  const size = byteLength(value);
  if (size > run.limits.maxOutputBytes) {
    return fail(run, {
      message: `The script returned ${size} bytes and the limit is ${run.limits.maxOutputBytes}. Return less: a summary, a count or only the rows that matter.`,
    });
  }
  run.recorder.record({ type: "run.completed", value });
  return { status: "completed", value, journal: run.recorder.journal };
}

function fail(run: ScriptRun, failure: { message: string; line?: number }): CodeResult {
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
