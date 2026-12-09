import type { Answer } from "../policy/policy.js";
import type { CodeResult, GateTool, PendingCall, RunOptions } from "./code-mode.js";

/** Decides a tool call that the policy sent to a human. */
export type Approve = (pending: PendingCall) => Answer | Promise<Answer>;

export type FinishedRun = Exclude<CodeResult, { status: "suspended" }>;

const NOBODY_TO_ASK: Answer = {
  kind: "deny",
  reason: "This call needs a human's approval, and this application has nobody to ask.",
};

/**
 * Runs one call of the model to a tool until it completes or fails.
 * Adapters use this to give a framework one result. `input` is what the model sent:
 * `{ code }` for the code tool, the tool's own input for a tool called directly.
 * Each time the run suspends, `approve` answers and the run resumes.
 * Without `approve`, the answer is no.
 */
export async function runToEnd<HostContext>(
  tool: GateTool<HostContext>,
  input: unknown,
  approve?: Approve,
  runOptions: RunOptions<HostContext> = {},
): Promise<FinishedRun> {
  let result = await tool.run(input, runOptions);
  while (result.status === "suspended") {
    const answer = approve ? await approve(result.pending) : NOBODY_TO_ASK;
    result = await tool.resume(result.journal, answer, runOptions);
  }
  return result;
}
