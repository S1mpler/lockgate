import type { ToolCall } from "../bridge/protocol.js";
import type { Answer } from "../policy/policy.js";
import type { CodeResult, CodeTool, RunOptions } from "./code-mode.js";

/** Decides a tool call that the policy sent to a human. */
export type Approve = (pending: ToolCall) => Answer | Promise<Answer>;

export type FinishedRun = Exclude<CodeResult, { status: "suspended" }>;

const NOBODY_TO_ASK: Answer = {
  kind: "deny",
  reason: "This call needs a human's approval, and this application has nobody to ask.",
};

/**
 * Runs a script until it completes or fails. Adapters use this to give a framework one result.
 * Each time the run suspends, `approve` answers and the run resumes.
 * Without `approve`, the answer is no.
 */
export async function runToEnd(
  code: CodeTool,
  script: string,
  approve?: Approve,
  runOptions: RunOptions = {},
): Promise<FinishedRun> {
  let result = await code.execute({ code: script }, runOptions);
  while (result.status === "suspended") {
    const answer = approve ? await approve(result.pending) : NOBODY_TO_ASK;
    result = await code.resume(result.journal, answer, runOptions);
  }
  return result;
}
