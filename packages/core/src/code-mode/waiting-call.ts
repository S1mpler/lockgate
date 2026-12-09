import type { Journal } from "../journal/events.js";
import type { Json } from "../json.js";
import type { Answer } from "../policy/policy.js";
import type { CodeResult, GateTool, PendingCall, RunOptions } from "./code-mode.js";
import { isDirectCall } from "./direct-call.js";
import type { FinishedRun } from "./run-to-end.js";

/**
 * A call of the model to a tool that waits for a human's answer. It is plain JSON:
 * store it, show `pending` to a person, and resume in a later request, even in another process.
 *
 * Keep it on the server. Whoever can change the journal can change what the run does.
 * Each pause is resumed once. A second resume of the same copy is refused by the code tool's
 * `store.resumes` ledger, which by default only knows this process.
 */
export interface WaitingCall {
  /** The framework's id of the model's call to the tool, so the result can answer it. */
  callId: string;
  /** The tool call that needs an answer: one inside the script, or the direct call itself. */
  pending: PendingCall;
  journal: Journal;
}

export type CallStep =
  | { status: "done"; run: FinishedRun }
  | { status: "waiting"; waiting: WaitingCall };

/**
 * Runs one call of the model until it finishes or first needs a human.
 * `input` is what the model sent. Adapters build their own `start` on this.
 */
export async function startCall<HostContext>(
  tool: GateTool<HostContext>,
  callId: string,
  input: unknown,
  runOptions: RunOptions<HostContext> = {},
): Promise<CallStep> {
  return stepOf(callId, await tool.run(input, runOptions));
}

/** Continues a waiting call with the human's answer. The script may ask again about a later tool call. */
export async function resumeCall<HostContext>(
  tool: GateTool<HostContext>,
  waiting: WaitingCall,
  answer: Answer,
  runOptions: RunOptions<HostContext> = {},
): Promise<CallStep> {
  return stepOf(waiting.callId, await tool.resume(waiting.journal, answer, runOptions));
}

/** What the model sent in a waiting call: `{ code }`, or the input of the tool it called directly. */
export function inputOf(waiting: WaitingCall): Json {
  return isDirectCall(waiting.journal) ? waiting.pending.input : { code: scriptOf(waiting) };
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
