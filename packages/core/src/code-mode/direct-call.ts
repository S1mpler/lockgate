import type { BridgeRequest, BridgeResponse } from "../bridge/protocol.js";
import type { Executor, ExecutorCapabilities, RunResult } from "../executor/executor.js";
import type { Journal } from "../journal/events.js";
import { API_NAME } from "../typegen/typings.js";

/** The executor name the journal records for a tool the model called directly. */
export const DIRECT_EXECUTOR_NAME = "direct";

/** No model-written code runs in a direct call, so there is nothing to isolate. */
const NOTHING_TO_ISOLATE: ExecutorCapabilities = {
  isolation: "none",
  network: "none",
  snapshot: false,
};

/**
 * The script that does what a direct call does. The journal records it as the run's code,
 * so a direct call reads, replays and resumes like every other run.
 */
export function scriptOfCall({ tool, input }: BridgeRequest): string {
  return `return await ${API_NAME}.${tool}(${JSON.stringify(input)});`;
}

export function isDirectCall(journal: Journal): boolean {
  const started = journal.events.find((event) => event.type === "run.started");
  return started?.executor === DIRECT_EXECUTOR_NAME;
}

/**
 * Stands in for the sandbox when the model calls one tool directly.
 * It makes that one call through the bridge, so the policy and the journal see it as usual.
 */
export function directCall(request: BridgeRequest): Executor {
  return {
    name: DIRECT_EXECUTOR_NAME,
    capabilities: NOTHING_TO_ISOLATE,
    async run({ bridge, limits }) {
      const outOfTime = Promise.withResolvers<RunResult>();
      const timer = setTimeout(
        () => outOfTime.resolve(tookTooLong(request.tool, limits.timeoutMs)),
        limits.timeoutMs,
      );
      try {
        return await Promise.race([bridge(request).then(resultOf), outOfTime.promise]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function resultOf(response: BridgeResponse): RunResult {
  switch (response.status) {
    case "ok":
      return { status: "completed", value: response.output };
    case "error":
      return { status: "failed", error: { message: response.message } };
    case "suspend":
      return { status: "suspended" };
  }
}

function tookTooLong(tool: string, timeoutMs: number): RunResult {
  return {
    status: "failed",
    error: { message: `${tool} did not finish within the time limit of ${timeoutMs} ms.` },
  };
}
