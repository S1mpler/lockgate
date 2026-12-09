# 0032. Dry runs, approved plans and idempotency keys

Status: accepted
Date: 2026-12-09

## Context

A script that updates 14 invoices makes 14 writes. With the default policy each
one asks a person, so the person answers 14 questions, one at a time, without
seeing the whole change. Products want to show the change first ("this will
update 14 invoices") and ask once.

A write can also run twice. A resume replays completed calls from the journal,
but if the process stops after a tool made its change and before the journal
was saved, the host resumes from the older journal and the call runs again.
The resume ledger cannot help: it was claimed by the run that stopped.

Tools already declare `effects`, so lockgate knows which calls change things.

## Decision

- **`code.plan({ code })` dry-runs a script.** It uses the same compiler,
  sandbox, policy and journal as `execute`. Reads run. Writes and destructive
  calls do not: the bridge calls the tool's optional `simulate` instead, and
  gives the script `null` when the tool has none. The result is a
  `PlanResult`: `planned` with the value and a `Plan`, or `failed`. It never
  suspends.
- **Quotas ([0029](0029-quotas.md)) count what really runs.** The reads of a dry
  run are charged like any call, so a dry run cannot read past a quota.
  Simulated writes run nothing and cost nothing; the real run charges them.
- **A preview carries the tool's labels ([0031](0031-data-flow-labels.md)).**
  `tool.simulated` records them and the run counts them as read, as for a real
  output, so a data-flow rule refuses or asks in the dry run where it would in
  the real run.
- **A plan is the list of writes the dry run met,** each a `ToolCall` with the
  policy's decision. Denied calls fail in the dry run as in a real run and are
  not in the plan. A read the policy would ask about fails the dry run, because
  a dry run asks nobody and cannot simulate a read.
- **`execute(..., { approvedPlan })` makes the planned changes without
  asking.** When the policy answers `ask` and the call is in the plan, the
  decision becomes `allow` by the rule `approved-plan`. The match is exact: the
  same tool and the same input. Each planned change permits one call. A call
  outside the plan goes through the policy as usual, so a write whose input
  changed because the data changed since the dry run still asks. A plan never
  overrides `deny`: it only answers questions.
- **A resumed run counts what it already did.** Calls replayed from the journal
  use up their planned changes, so a resume cannot repeat an approved change.
- **The journal shows it.** New events: `tool.simulated` for each simulated
  write, `run.planned` to end a dry run with its plan, and `plan.applied` at the
  start of a run with an approved plan, naming the dry run's id. The plan is
  read from `run.planned`, so the journal stays the one record.
- **`code.applyPlan(journal, answer)` answers a stored dry run,** like `resume`
  answers a pause. It reads the script and the plan from the journal, so the
  host keeps one thing, the journal. `allow` runs the script with the plan
  approved. `deny` records `run.failed` in the dry run's journal and makes no
  change. Each plan is answered once, through the same ledger as resumes.
- **Adapters take `approvePlan` next to `approve`.** `runToEnd` dry-runs a
  script, asks `approvePlan` once and applies the answer. It falls back to
  asking per call when there is nothing to ask about the plan, when the dry run
  fails, and for a direct call, so a host is never asked less than before for
  a call outside an approved plan. The MCP adapter's `"ask-client"` shows the
  plan through elicitation, written by `describePlan`. The adapter
  conformance suite checks both answers.
- **Every call gets `ctx.idempotencyKey`,** `<runId>/<callId>`. A resume keeps
  the run id and repeats the call ids, so a call made again after a crash has
  the same key. Tools pass it to APIs that drop repeated writes.
- **The journal format version stays 1.** The new events only appear in new
  journals. A dry run's journal has no pause, so `resume` refuses it, as it
  refuses any journal without one.

## Consequences

- `ToolDescriptor` and `defineTool` have an optional `simulate`. Sources that do
  not know how to preview a write, such as the MCP source, give `null` in a dry
  run. A script that uses the result of a write may fail in a dry run.
- `CallContext.idempotencyKey` is required. Code that builds a `CallContext` by
  hand, mostly tests, must set it.
- `CodeTool` has `plan` and `applyPlan`. A code tool written by hand needs both.
- With `approvePlan`, a script's reads run twice: in the dry run and in the
  real run. They are charged to quotas twice too.
- Plan approval works within one request. Waiting for a person's answer to a
  plan across requests needs a new kind of `WaitingCall` for `startCall` and
  `resumeCall`; `applyPlan` is the core part of it. That is left for later.
- The plan is approved by its content, not by a signature. Like a journal, it
  must stay on the server.
