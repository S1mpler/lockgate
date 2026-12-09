import {
  BRIDGE_FUNCTION_NAME,
  type Executor,
  type Json,
  type RunRequest,
  type RunResult,
  type SandboxLog,
  type ScriptFailure,
} from "@forceps/lockgate-core";

type BridgeFunction = (tool: string, input: Json) => Promise<Json>;
type GuestConsole = Record<
  "log" | "info" | "debug" | "warn" | "error",
  (...values: unknown[]) => void
>;

/**
 * Runs scripts in the test's own process, with NO isolation: a script can reach everything
 * the test can. It starts instantly, so it suits unit tests of your tools and policy.
 * Never use it for code a model wrote. It reports `isolation: "none"` in every journal.
 *
 * Unlike a real executor it does not limit memory, cannot stop a script that never awaits,
 * and leaves the clock and `Math.random` as they are.
 */
export function fakeExecutor(): Executor {
  return {
    name: "fake",
    capabilities: { isolation: "none", network: "configurable", snapshot: false },
    run: (request) => Promise.race([evaluated(request), stopped(request)]),
  };
}

function evaluated(request: RunRequest): Promise<RunResult> {
  const { promise: suspended, resolve: suspend } = Promise.withResolvers<RunResult>();
  const neverSettles = new Promise<Json>(() => {});

  const callTool: BridgeFunction = async (tool, input) => {
    const response = await request.bridge({ tool, input });
    if (response.status === "ok") return response.output;
    if (response.status === "error") throw new Error(response.message);
    suspend({ status: "suspended" });
    return neverSettles;
  };

  const finished = evaluate(request.program, callTool, consoleFor(request.log)).then(
    (value): RunResult => ({ status: "completed", value: asJson(value) }),
    (error): RunResult => ({ status: "failed", error: failureOf(error) }),
  );
  return Promise.race([finished, suspended]);
}

async function evaluate(
  program: string,
  callTool: BridgeFunction,
  guestConsole: GuestConsole,
): Promise<unknown> {
  const evaluateProgram = new Function(
    BRIDGE_FUNCTION_NAME,
    "console",
    "program",
    "return eval(program)",
  );
  return evaluateProgram(callTool, guestConsole, program);
}

function consoleFor(log: (entry: SandboxLog) => void): GuestConsole {
  const at =
    (level: SandboxLog["level"]) =>
    (...values: unknown[]) =>
      log({ level, message: values.map(printed).join(" ") });
  return {
    log: at("log"),
    info: at("log"),
    debug: at("log"),
    warn: at("warn"),
    error: at("error"),
  };
}

function printed(value: unknown): string {
  return typeof value === "string" ? value : (JSON.stringify(value) ?? String(value));
}

function stopped({ limits, signal }: RunRequest): Promise<RunResult> {
  const failed = (message: string): RunResult => ({ status: "failed", error: { message } });
  return new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve(failed(`The script ran longer than ${limits.timeoutMs} ms.`)),
      limits.timeoutMs,
    );
    timer.unref?.();
    const cancel = () => resolve(failed("The run was cancelled."));
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
  });
}

/** What survives JSON is what a real sandbox would hand back. */
function asJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value) ?? "null");
}

function failureOf(error: unknown): ScriptFailure {
  if (!(error instanceof Error)) return { message: String(error) };
  const frameInProgram = /<anonymous>:(\d+):\d+/.exec(error.stack ?? "");
  return {
    message: error.message,
    ...(frameInProgram && { line: Number(frameInProgram[1]) }),
  };
}
