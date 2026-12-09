import type { Journal, RunEvent } from "@forceps/lockgate-core";

/**
 * One self-contained HTML page for a journal: the script, then every event on a timeline
 * with its time, what happened and the full event. It loads nothing from the network.
 */
export function journalPage(journal: Journal): string {
  const started = journal.events[0] ? Date.parse(journal.events[0].at) : 0;
  const toolNames = new Map<string, string>();
  const rows = journal.events.map((event) => {
    if (event.type === "tool.requested") toolNames.set(event.callId, event.tool);
    return row(event, Date.parse(event.at) - started, (callId) => toolNames.get(callId) ?? callId);
  });
  const script = journal.events.find((event) => event.type === "run.started")?.code ?? "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lockgate run ${escapeHtml(journal.runId)}</title>
<style>${STYLE}</style>
</head>
<body>
<header>
  <h1>Run <code>${escapeHtml(journal.runId)}</code></h1>
  <p class="status status-${outcomeOf(journal)}">${outcomeOf(journal)} · ${journal.events.length} events · journal format ${journal.formatVersion}</p>
</header>
<section>
  <h2>Script</h2>
  <pre class="script">${numbered(script)}</pre>
</section>
<section>
  <h2>Timeline</h2>
  <ol class="timeline">
${rows.join("\n")}
  </ol>
</section>
</body>
</html>
`;
}

type Outcome = "completed" | "planned" | "failed" | "suspended" | "running";

function outcomeOf(journal: Journal): Outcome {
  const last = journal.events.at(-1)?.type;
  if (last === "run.completed") return "completed";
  if (last === "run.planned") return "planned";
  if (last === "run.failed") return "failed";
  if (last === "run.suspended") return "suspended";
  return "running";
}

function row(event: RunEvent, offsetMs: number, toolOf: (callId: string) => string): string {
  return `    <li class="event kind-${kindOf(event)}">
      <span class="time">+${offsetMs} ms</span>
      <span class="type">${escapeHtml(event.type)}</span>
      <span class="summary">${escapeHtml(summaryOf(event, toolOf))}</span>
      <details><summary>event</summary><pre>${escapeHtml(JSON.stringify(event, null, 2))}</pre></details>
    </li>`;
}

function kindOf(event: RunEvent): "tool" | "policy" | "error" | "log" | "run" {
  switch (event.type) {
    case "tool.requested":
    case "tool.completed":
    case "tool.simulated":
      return "tool";
    case "policy.decided":
      return event.decision.kind === "allow" ? "policy" : "error";
    case "quota.charged":
      return "policy";
    case "quota.exceeded":
    case "tool.failed":
    case "run.failed":
    case "compile.rejected":
      return "error";
    case "sandbox.log":
      return "log";
    default:
      return "run";
  }
}

function summaryOf(event: RunEvent, toolOf: (callId: string) => string): string {
  switch (event.type) {
    case "run.started":
      return `on ${event.executor}, isolation ${event.capabilities.isolation}`;
    case "run.resumed":
      return `${toolOf(event.callId)}: ${event.answer.kind}`;
    case "compile.rejected":
      return event.diagnostics
        .map((diagnostic) => `line ${diagnostic.line ?? "?"}: ${diagnostic.message}`)
        .join("; ");
    case "tool.requested":
      return `${event.tool}(${JSON.stringify(event.input)})`;
    case "policy.decided": {
      const { decision } = event;
      const detail =
        decision.kind === "deny"
          ? `: ${decision.reason}`
          : decision.kind === "ask"
            ? `: ${decision.prompt}`
            : "";
      return `${decision.kind} by ${decision.rule}${detail}`;
    }
    case "quota.charged":
      return `${event.quota}: ${event.used} of ${event.max} used`;
    case "quota.exceeded":
      return `${event.quota}: ${event.used} of ${event.max} used, needs ${event.units}, resets at ${event.resetsAt}`;
    case "tool.completed":
      return `${toolOf(event.callId)} in ${event.durationMs} ms`;
    case "tool.failed":
      return `${toolOf(event.callId)} in ${event.durationMs} ms: ${event.message}`;
    case "tool.simulated":
      return `${toolOf(event.callId)} simulated, not run`;
    case "plan.applied":
      return `applies plan ${event.planRunId}: ${event.changes} approved change(s)`;
    case "sandbox.log":
      return `console.${event.level}: ${event.message}`;
    case "run.suspended":
      return `${toolOf(event.callId)} waits for a human`;
    case "run.completed":
      return JSON.stringify(event.value);
    case "run.planned":
      return `${event.changes.length} planned change(s): ${event.changes.map((change) => change.tool).join(", ")}`;
    case "run.failed":
      return event.error.line === undefined
        ? event.error.message
        : `line ${event.error.line}: ${event.error.message}`;
  }
}

function numbered(code: string): string {
  return code
    .split("\n")
    .map(
      (line, index) =>
        `<span class="line"><span class="number">${index + 1}</span>${escapeHtml(line)}</span>`,
    )
    .join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const STYLE = `
:root { color-scheme: light dark; --muted: #6b7280; --line: #e5e7eb; --ok: #15803d; --bad: #b91c1c; --wait: #b45309; }
@media (prefers-color-scheme: dark) { :root { --muted: #9ca3af; --line: #374151; --ok: #4ade80; --bad: #f87171; --wait: #fbbf24; } }
body { font: 14px/1.5 system-ui, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1rem; }
h1 { font-size: 1.25rem; margin: 0; } h2 { font-size: 1rem; margin: 2rem 0 .5rem; }
code, pre, .time, .type { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.status { margin: .25rem 0 0; color: var(--muted); }
.status-completed, .status-planned { color: var(--ok); } .status-failed { color: var(--bad); } .status-suspended { color: var(--wait); }
pre { margin: 0; padding: .75rem; border: 1px solid var(--line); border-radius: 6px; overflow-x: auto; }
.script .line { display: block; } .script .number { display: inline-block; width: 2.5em; color: var(--muted); user-select: none; }
.timeline { list-style: none; padding: 0; margin: 0; border-left: 2px solid var(--line); }
.event { display: grid; grid-template-columns: 6rem 10rem 1fr; gap: .25rem 1rem; padding: .4rem .75rem; border-bottom: 1px solid var(--line); }
.event details { grid-column: 1 / -1; } .event summary { color: var(--muted); cursor: pointer; }
.time { color: var(--muted); } .summary { overflow-wrap: anywhere; }
.kind-error .type { color: var(--bad); } .kind-tool .type { color: var(--ok); } .kind-log .type { color: var(--muted); }
`;
