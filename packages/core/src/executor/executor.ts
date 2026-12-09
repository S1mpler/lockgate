import type { Bridge } from "../bridge/protocol.js";
import type { Json } from "../json.js";

export interface ExecutorCapabilities {
  isolation: "none" | "wasm" | "isolate" | "process" | "container" | "microvm";
  network: "none" | "configurable";
  snapshot: boolean;
}

export interface RunLimits {
  /**
   * Milliseconds on the clock for one run, from its start to its result: the script's own
   * work and the time it waits for its tool calls. Waiting for a person is not counted:
   * a run that pauses for an approval ends there, and the resumed run gets the time again.
   */
  timeoutMs: number;
  memoryMb: number;
  maxToolCalls: number;
  /** Bytes of JSON a script may return to the model. */
  maxOutputBytes: number;
  /**
   * Bytes of JSON the model may read from a tool it calls directly: the tool's `toModel`
   * of the output when it has one, the output otherwise. `codeMode` takes `maxOutputBytes`
   * for it when it is not given.
   */
  maxDirectOutputBytes: number;
  /** Bytes of console output events the journal keeps from one run. Core drops what comes after. */
  maxLogBytes: number;
  /** Bytes of output one tool call may return. A larger output fails the call and stays out of the journal. */
  maxToolOutputBytes: number;
}

export interface SandboxLog {
  level: "log" | "warn" | "error";
  message: string;
}

export interface RunRequest {
  /** Stays the same when a suspended run resumes. Executors derive the script's random seed from it. */
  runId: string;
  /** Epoch milliseconds of the run's first start. Executors give the script this as its fixed clock. */
  startedAt: number;
  /**
   * A complete JavaScript program. Evaluating it yields a promise of the script's result.
   * It expects one global function, named by `BRIDGE_FUNCTION_NAME`.
   */
  program: string;
  bridge: Bridge;
  limits: RunLimits;
  signal: AbortSignal;
  log(entry: SandboxLog): void;
}

export interface ScriptFailure {
  message: string;
  /** 1-based line in `program` where the script failed, when the sandbox can tell. */
  line?: number;
}

export type RunResult =
  | { status: "completed"; value: Json }
  | { status: "failed"; error: ScriptFailure }
  | { status: "suspended" };

/**
 * Runs model-written JavaScript in a sandbox. The sandbox is the security boundary.
 *
 * A resumed run replays its script from the start, so a script must behave the same every time.
 * An executor therefore freezes the clock at `startedAt` and seeds `Math.random` from `runId`.
 */
export interface Executor {
  readonly name: string;
  readonly capabilities: ExecutorCapabilities;
  run(request: RunRequest): Promise<RunResult>;
}
