import type { Bridge } from "../bridge/protocol.js";
import type { Json } from "../json.js";

export interface ExecutorCapabilities {
  isolation: "none" | "wasm" | "isolate" | "process" | "container" | "microvm";
  network: "none" | "configurable";
  snapshot: boolean;
}

export interface RunLimits {
  timeoutMs: number;
  memoryMb: number;
  maxToolCalls: number;
  maxOutputBytes: number;
}

export interface SandboxLog {
  level: "log" | "warn" | "error";
  message: string;
}

export interface RunRequest {
  runId: string;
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

/** Runs model-written JavaScript in a sandbox. The sandbox is the security boundary. */
export interface Executor {
  readonly name: string;
  readonly capabilities: ExecutorCapabilities;
  run(request: RunRequest): Promise<RunResult>;
}
