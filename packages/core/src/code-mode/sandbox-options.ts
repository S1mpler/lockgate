import type { Executor, RunLimits } from "../executor/executor.js";
import { bytesOf, type Duration, millisecondsOf, type Size } from "../units.js";

/** The limits of every run. Each has a default; give the ones you want to change. */
export interface SandboxLimits {
  /** Wall-clock time for a whole run, with the tool calls it waits for. A resumed run gets it again. Default `"30s"`. */
  timeout?: Duration;
  /** Memory a script may use. Default `"64mb"`. */
  memory?: Size;
  /** Tool calls one run may make. Default 100. */
  maxToolCalls?: number;
  /** The largest value a script may return to the model. Default `"64kb"`. */
  maxOutput?: Size;
  /** The largest result the model may read of a tool it calls directly. Defaults to `maxOutput`. */
  maxDirectOutput?: Size;
  /** Console output kept in the journal. Default `"64kb"`. */
  maxLogs?: Size;
  /** The largest result of one tool a script may receive. Default `"1mb"`. */
  maxToolOutput?: Size;
}

/** Where scripts run, and the limits of every run. */
export interface SandboxOptions extends SandboxLimits {
  executor: Executor;
}

const MEBIBYTE = 1024 * 1024;

export const DEFAULT_LIMITS: RunLimits = {
  timeoutMs: 30_000,
  memoryMb: 64,
  maxToolCalls: 100,
  maxOutputBytes: 64 * 1024,
  maxDirectOutputBytes: 64 * 1024,
  maxLogBytes: 64 * 1024,
  maxToolOutputBytes: MEBIBYTE,
};

/** The limits an executor gets: the defaults, with what the host changed. */
export function runLimitsOf(limits: SandboxLimits): RunLimits {
  const maxOutputBytes =
    bytes(limits.maxOutput, "sandbox.maxOutput") ?? DEFAULT_LIMITS.maxOutputBytes;
  const memoryBytes = bytes(limits.memory, "sandbox.memory");
  return {
    timeoutMs:
      limits.timeout === undefined
        ? DEFAULT_LIMITS.timeoutMs
        : millisecondsOf(limits.timeout, "sandbox.timeout"),
    memoryMb: memoryBytes === undefined ? DEFAULT_LIMITS.memoryMb : memoryBytes / MEBIBYTE,
    maxToolCalls: limits.maxToolCalls ?? DEFAULT_LIMITS.maxToolCalls,
    maxOutputBytes,
    maxDirectOutputBytes:
      bytes(limits.maxDirectOutput, "sandbox.maxDirectOutput") ?? maxOutputBytes,
    maxLogBytes: bytes(limits.maxLogs, "sandbox.maxLogs") ?? DEFAULT_LIMITS.maxLogBytes,
    maxToolOutputBytes:
      bytes(limits.maxToolOutput, "sandbox.maxToolOutput") ?? DEFAULT_LIMITS.maxToolOutputBytes,
  };
}

function bytes(size: Size | undefined, option: string): number | undefined {
  return size === undefined ? undefined : bytesOf(size, option);
}
