import { type ApprovePlan, needsApproval } from "../plan/plan.js";
import type { Answer } from "../policy/policy.js";
import type { CodeResult, CodeTool, GateTool, PendingCall, RunOptions } from "./code-mode.js";

/** Decides a tool call that the policy sent to a human. */
export type Approve = (pending: PendingCall) => Answer | Promise<Answer>;

/** Who answers for the host: each call on its own, or the whole plan of a script at once. */
export interface Approvers {
  /** Answers each call that waits for a person. Without it, the answer is no. */
  approve?: Approve | undefined;
  /**
   * Answers the plan of a script once, before it runs: the script is dry-run first, and
   * `allow` makes all of its planned changes without asking about each. A call that is not
   * in the plan still goes to `approve`. Reads run twice, once in the dry run.
   */
  approvePlan?: ApprovePlan | undefined;
}

export type FinishedRun = Exclude<CodeResult, { status: "suspended" }>;

/** What the model reads when the policy asked and the host gave no `approve`. */
export const NOBODY_TO_ASK_REASON =
  "This call needs a human's approval, and this application has nobody to ask.";

const NOBODY_TO_ASK: Answer = { kind: "deny", reason: NOBODY_TO_ASK_REASON };

/**
 * Runs one call of the model to a tool until it completes or fails.
 * Adapters use this to give a framework one result. `input` is what the model sent:
 * `{ code }` for the code tool, the tool's own input for a tool called directly.
 * With `approvePlan`, a script is dry-run first and its plan answered once.
 * Each time the run suspends, `approve` answers and the run resumes.
 * Without `approve`, the answer is no.
 */
export async function runToEnd<HostContext>(
  tool: GateTool<HostContext>,
  input: unknown,
  approvers?: Approve | Approvers,
  runOptions: RunOptions<HostContext> = {},
): Promise<FinishedRun> {
  const { approve, approvePlan } =
    typeof approvers === "function"
      ? { approve: approvers, approvePlan: undefined }
      : (approvers ?? {});
  let result =
    (approvePlan && (await runWithPlan(tool, input, approvePlan, runOptions))) ??
    (await tool.run(input, runOptions));
  while (result.status === "suspended") {
    const answer = approve ? await approve(result.pending) : NOBODY_TO_ASK;
    result = await tool.resume(result.journal, answer, runOptions);
  }
  return result;
}

/**
 * Dry-runs a script and asks about its plan. Nothing when there is no plan to ask about:
 * a direct call, a dry run that failed, or a plan the policy allows without a person.
 * The caller then runs the script as usual, and the policy decides each call.
 */
async function runWithPlan<HostContext>(
  tool: GateTool<HostContext>,
  input: unknown,
  approvePlan: ApprovePlan,
  runOptions: RunOptions<HostContext>,
): Promise<CodeResult | undefined> {
  const script = (input as { code?: unknown } | null)?.code;
  if (!canPlan(tool) || typeof script !== "string") return undefined;

  const { approvedPlan: _ignored, ...planOptions } = runOptions;
  const dryRun = await tool.plan({ code: script }, planOptions);
  if (dryRun.status !== "planned" || !needsApproval(dryRun.plan)) return undefined;

  const answer = await approvePlan(dryRun.plan);
  return tool.applyPlan(dryRun.journal, answer, planOptions);
}

function canPlan<HostContext>(tool: GateTool<HostContext>): tool is CodeTool<HostContext> {
  const candidate = tool as Partial<CodeTool<HostContext>>;
  return typeof candidate.plan === "function" && typeof candidate.applyPlan === "function";
}
