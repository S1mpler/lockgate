import { BRIDGE_FUNCTION_NAME } from "../bridge/protocol.js";
import type { Executor, RunRequest, RunResult, ScriptFailure } from "../executor/executor.js";
import { type Json, toJson } from "../json.js";

type BridgeFunction = (tool: string, input: Json) => Promise<Json>;

/** Runs programs in this process with no isolation at all. For lockgate's own tests only. */
export function unsafeInProcessExecutor(): Executor {
  return {
    name: "unsafe-in-process",
    capabilities: { isolation: "none", network: "configurable", snapshot: false },
    run,
  };
}

function run(request: RunRequest): Promise<RunResult> {
  const { promise: suspended, resolve: suspend } = Promise.withResolvers<RunResult>();
  const neverSettles = new Promise<Json>(() => {});

  const callTool: BridgeFunction = async (tool, input) => {
    const response = await request.bridge({ tool, input });
    if (response.status === "ok") return response.output;
    if (response.status === "error") throw new Error(response.message);
    suspend({ status: "suspended" });
    return neverSettles;
  };

  const finished = evaluate(request.program, callTool).then(
    (value): RunResult => ({ status: "completed", value: toJson(value) }),
    (error): RunResult => ({ status: "failed", error: failureOf(error) }),
  );
  return Promise.race([finished, suspended]);
}

async function evaluate(program: string, callTool: BridgeFunction): Promise<unknown> {
  const evaluateWithBridge = new Function(BRIDGE_FUNCTION_NAME, "program", "return eval(program)");
  return evaluateWithBridge(callTool, program);
}

function failureOf(error: unknown): ScriptFailure {
  if (!(error instanceof Error)) return { message: String(error) };
  const frameInProgram = /<anonymous>:(\d+):\d+/.exec(error.stack ?? "");
  return {
    message: error.message,
    ...(frameInProgram && { line: Number(frameInProgram[1]) }),
  };
}
