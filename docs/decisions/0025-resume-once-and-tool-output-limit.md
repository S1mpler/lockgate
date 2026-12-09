# 0025. Each pause resumes once, and tool output has a limit

Status: accepted
Date: 2026-12-09

## Context

[0020](0020-approval-across-requests.md) left two things to the host. Resuming
the same stored waiting call twice ran the approved tool twice, so an approval
form sent twice could charge a customer twice. And a tool's output went into the
journal whole: a 5 MB answer stayed in host memory and in every stored waiting
call and audit record.

## Decision

- **A ledger claims each pause before it resumes.** A pause is the run id and
  the sequence number of its `run.suspended` event. `resume` asks
  `ResumeLedger.claim(pauseId)` and refuses with an error when the pause was
  already claimed. Nothing runs and nothing is recorded.
- **The default ledger is shared by every code tool in the process.** A resume
  usually builds a new code tool, so a ledger per code tool would catch nothing.
  Hosts with several processes pass `codeMode({ resumes })` backed by a shared
  store, with an atomic check and write.
- **A pause is claimed before the run continues.** If the resume then breaks,
  the pause cannot be retried. That fails closed: a lost answer is better than
  a write made twice.
- **`RunLimits.maxToolOutputBytes`, 1 MB by default.** A larger output fails the
  call with `tool.failed` and stays out of the journal. The tool did run, so the
  message says so, and for a tool that is not a read it says not to call again.
  Truncating the output instead would give the script data that looks whole.

## Consequences

- This replaces the consequence of 0020 that resuming twice runs the tool twice.
- The default ledger keeps one short string per resumed pause for as long as
  the process runs.
- Executors that build `RunLimits` themselves must set `maxToolOutputBytes`.
