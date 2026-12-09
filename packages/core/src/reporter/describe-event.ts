import { DIRECT_EXECUTOR_NAME } from "../code-mode/direct-call.js";
import type { RunEvent } from "../journal/events.js";
import type { Json } from "../json.js";

const LONGEST_VALUE = 120;

/** One event as one or more lines a developer can read. `toolOf` names the tool of an earlier call. */
export function describeEvent(event: RunEvent, toolOf: (callId: string) => string): string {
  switch (event.type) {
    case "run.started":
      return (
        (event.executor === DIRECT_EXECUTOR_NAME
          ? "direct call started (no code runs)"
          : `run started on ${event.executor} (isolation: ${event.capabilities.isolation})`) +
        labeled(event.labels)
      );
    case "run.resumed":
      return `run resumed: ${toolOf(event.callId)} ${answered(event.answer)}`;
    case "compile.rejected":
      return ["code rejected by the compiler", ...event.diagnostics.map(located)].join("\n  ");
    case "tool.requested":
      return `  call ${event.tool}(${short(event.input)})`;
    case "policy.decided":
      return `    policy: ${answered(event.decision)} [${event.decision.rule}]`;
    case "quota.charged":
      return `    quota ${event.quota}: ${event.used} of ${event.max} used`;
    case "quota.exceeded":
      return `    quota ${event.quota} EXCEEDED: ${event.used} of ${event.max} used, needs ${event.units}, resets at ${event.resetsAt}`;
    case "tool.completed":
      return `  done ${toolOf(event.callId)} in ${event.durationMs} ms${labeled(event.labels)}: ${short(event.output)}`;
    case "tool.failed":
      return `  FAILED ${toolOf(event.callId)} in ${event.durationMs} ms${labeled(event.labels)}: ${event.message}`;
    case "tool.simulated":
      return `  simulated ${toolOf(event.callId)}${labeled(event.labels)}: ${short(event.output)}`;
    case "sandbox.log":
      return `  console.${event.level}: ${event.message}`;
    case "run.suspended":
      return `run suspended: ${toolOf(event.callId)} waits for an answer`;
    case "run.completed":
      return `run completed: ${short(event.value)}`;
    case "run.planned":
      return [
        `dry run planned ${event.changes.length} change(s): ${short(event.value)}`,
        ...event.changes.map((change) => `${change.tool}(${short(change.input)})`),
      ].join("\n  ");
    case "plan.applied":
      return `applying plan ${event.planRunId} (${event.changes} change(s) approved)`;
    case "run.failed":
      return `run FAILED: ${event.error.message}`;
  }
}

function labeled(labels: string[] | undefined): string {
  return labels === undefined ? "" : ` [data: ${labels.join(", ")}]`;
}

function answered(verdict: { kind: string; reason?: string; prompt?: string }): string {
  const detail = verdict.reason ?? verdict.prompt;
  return detail === undefined ? verdict.kind : `${verdict.kind} (${detail})`;
}

function located(diagnostic: { message: string; line?: number }): string {
  return diagnostic.line === undefined
    ? diagnostic.message
    : `line ${diagnostic.line}: ${diagnostic.message}`;
}

function short(value: Json): string {
  const text = JSON.stringify(value) ?? "undefined";
  return text.length > LONGEST_VALUE
    ? `${text.slice(0, LONGEST_VALUE)}… (${text.length} characters)`
    : text;
}
