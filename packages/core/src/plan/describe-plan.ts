import type { Plan, PlannedChange } from "./plan.js";

/**
 * The plan as text a person can approve: each change with its tool, its input
 * and the policy's question. Show it as it is, or build your own view from `plan.changes`.
 */
export function describePlan(plan: Plan): string {
  if (plan.changes.length === 0) return "The script makes no changes.";
  const count = plan.changes.length === 1 ? "1 change" : `${plan.changes.length} changes`;
  return [`The script will make ${count}:`, ...plan.changes.map(describeChange)].join("\n");
}

function describeChange(change: PlannedChange, index: number): string {
  const call = `${index + 1}. ${change.tool} (${change.effects}) with ${JSON.stringify(change.input)}`;
  return change.decision.kind === "ask" ? `${call}\n   ${change.decision.prompt}` : call;
}
