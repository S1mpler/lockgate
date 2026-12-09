import type { RunLimits, ScriptFailure } from "@forceps/lockgate-core";

export const PROGRAM_FILE = "script.js";

/** What QuickJS reports when a script throws: an Error's fields, or any thrown value. */
interface ThrownInGuest {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
  lineNumber?: unknown;
}

export function timedOut(limits: RunLimits): ScriptFailure {
  return { message: `The script ran longer than ${limits.timeoutMs} ms.` };
}

export const ABORTED: ScriptFailure = { message: "The host stopped the run." };

export const NESTED_TOO_DEEPLY: ScriptFailure = {
  message: "The script nested calls or data too deeply for the sandbox.",
};

export function failureOf(thrown: unknown, limits: RunLimits): ScriptFailure {
  if (typeof thrown !== "object" || thrown === null) return { message: String(thrown) };

  const error = thrown as ThrownInGuest;
  const line = lineOf(error);
  return {
    message: messageOf(error, limits),
    ...(line !== undefined && { line }),
  };
}

function messageOf(error: ThrownInGuest, limits: RunLimits): string {
  const message = typeof error.message === "string" ? error.message : JSON.stringify(error);
  const isEngineError = error.name === "InternalError";

  if (isEngineError && message === "interrupted") return timedOut(limits).message;
  if (isEngineError && message === "out of memory") {
    return `The script used more than ${limits.memoryMb} MB of memory.`;
  }
  if (isEngineError && message === "stack overflow") return NESTED_TOO_DEEPLY.message;
  return error.name === "Error" || error.name === undefined
    ? message
    : `${String(error.name)}: ${message}`;
}

function lineOf(error: ThrownInGuest): number | undefined {
  const frameInProgram = new RegExp(`${PROGRAM_FILE}:(\\d+)`).exec(String(error.stack ?? ""));
  if (frameInProgram !== null) return Number(frameInProgram[1]);
  return typeof error.lineNumber === "number" ? error.lineNumber : undefined;
}
