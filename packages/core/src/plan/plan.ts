import type { BridgeRequest, ToolCall } from "../bridge/protocol.js";
import type { Journal, RunError } from "../journal/events.js";
import type { Json } from "../json.js";
import type { Decision } from "../policy/policy.js";

/** A change a dry run would have made: a call to a tool that writes, and what the policy said about it. */
export interface PlannedChange extends ToolCall {
  effects: "write" | "destructive";
  /** The policy's decision. A plan holds no denied calls: they fail in the dry run as in a real run. */
  decision: Decision & { kind: "allow" | "ask" };
}

/**
 * The changes a script would make, found by a dry run. Show it to a person, and pass it
 * as `approvedPlan` to a real run of the script: each change in it then runs without asking.
 * It is plain JSON. Keep it on the server: whoever can change it can change what is approved.
 */
export interface Plan {
  /** The dry run that made the plan. A run that applies it records this id. */
  runId: string;
  changes: PlannedChange[];
}

export type PlanResult =
  | { status: "planned"; value: Json; plan: Plan; journal: Journal }
  | { status: "failed"; error: RunError; journal: Journal };

/** The rule recorded for a call that ran because it was in the approved plan. */
export const APPROVED_PLAN = "approved-plan";

/**
 * The changes of an approved plan that a run has not made yet.
 * Each change permits one call with the same tool and the same input, once.
 */
export class PlanApprovals {
  private readonly remaining: string[];

  constructor(readonly plan: Plan) {
    this.remaining = plan.changes.map(keyOf);
  }

  /** Uses up the plan's permission for this call. False when the plan has none left for it. */
  take(request: BridgeRequest): boolean {
    const index = this.remaining.indexOf(keyOf(request));
    if (index === -1) return false;
    this.remaining.splice(index, 1);
    return true;
  }
}

function keyOf(request: BridgeRequest): string {
  return JSON.stringify([request.tool, request.input]);
}
