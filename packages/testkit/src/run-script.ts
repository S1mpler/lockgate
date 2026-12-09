import type {
  Bridge,
  Executor,
  RunLimits,
  RunRequest,
  RunResult,
  SandboxLog,
} from "@forceps/lockgate-core";

export interface ScriptRunOptions {
  runId?: string;
  startedAt?: number;
  bridge?: Bridge;
  limits?: Partial<RunLimits>;
  signal?: AbortSignal;
  log?: (entry: SandboxLog) => void;
}

const QUICK_LIMITS: RunLimits = {
  timeoutMs: 2_000,
  memoryMb: 32,
  maxToolCalls: 100,
  maxOutputBytes: 64 * 1024,
  maxDirectOutputBytes: 64 * 1024,
  maxLogBytes: 64 * 1024,
  maxToolOutputBytes: 1024 * 1024,
};

const noTools: Bridge = async ({ tool }) => ({ status: "error", message: `No tool "${tool}".` });

/** Runs the body of an async function in an executor, the way core does, without core. */
export function runScript(
  executor: Executor,
  script: string,
  options: ScriptRunOptions = {},
): Promise<RunResult> {
  const request: RunRequest = {
    runId: options.runId ?? "conformance-run",
    startedAt: options.startedAt ?? Date.UTC(2026, 0, 1),
    program: `(async () => {${script}\n})()`,
    bridge: options.bridge ?? noTools,
    limits: { ...QUICK_LIMITS, ...options.limits },
    signal: options.signal ?? new AbortController().signal,
    log: options.log ?? (() => {}),
  };
  return executor.run(request);
}
