import type { Journal } from "../journal/events.js";
import type { Answer } from "../policy/policy.js";
import type { CodeResult, CodeTool, PendingCall, RunOptions } from "./code-mode.js";
import type { FinishedRun } from "./run-to-end.js";

/**
 * A run of the code tool that waits for a human's answer. It is plain JSON:
 * store it, show `pending` to a person, and resume in a later request, even in another process.
 *
 * Keep it on the server. Whoever can change the journal can change what the run does.
 * Each pause is resumed once. A second resume of the same copy is refused by the code tool's
 * `resumes` ledger, which by default only knows this process.
 */
export interface WaitingCall {
  /** The framework's id of the model's call to the code tool, so the result can answer it. */
  callId: string;
  /** The tool call inside the script that needs an answer. */
  pending: PendingCall;
  journal: Journal;
}

export type CallStep =
  | { status: "done"; run: FinishedRun }
  | { status: "waiting"; waiting: WaitingCall };

/** Runs a script until it finishes or first needs a human. Adapters build their own `start` on this. */
export async function startCall(
  code: CodeTool,
  callId: string,
  script: string,
  runOptions: RunOptions = {},
): Promise<CallStep> {
  return stepOf(callId, await code.execute({ code: script }, runOptions));
}

/** Continues a waiting call with the human's answer. The script may ask again about a later tool call. */
export async function resumeCall(
  code: CodeTool,
  waiting: WaitingCall,
  answer: Answer,
  runOptions: RunOptions = {},
): Promise<CallStep> {
  return stepOf(waiting.callId, await code.resume(waiting.journal, answer, runOptions));
}

/** The script of a waiting call, as the model wrote it. */
export function scriptOf(waiting: WaitingCall): string {
  const started = waiting.journal.events.find((event) => event.type === "run.started");
  if (started === undefined) throw new Error("The journal has no run.started event.");
  return started.code;
}

function stepOf(callId: string, result: CodeResult): CallStep {
  if (result.status !== "suspended") return { status: "done", run: result };
  return {
    status: "waiting",
    waiting: { callId, pending: result.pending, journal: result.journal },
  };
}
