# 0005. One event journal for trace, audit and replay

Status: accepted
Date: 2026-12-09

## Context

The first sketch had three separate records of a run: a `trace: Span[]` on the
result, a replay log for resume, and OpenTelemetry spans planned for v0.4. The
trace existed only after a run ended, a suspended run had no trace at all, and
three records can disagree.

## Decision

- Core emits typed events while a run happens. Each has a run id, a sequence
  number and a time.
- The ordered list of events is the journal. It is the only record of a run.
- Resume replays the journal. A tool call with a `tool.completed` event is
  answered from the journal and never runs again.
- `onEvent`, the console reporter and the OpenTelemetry exporter are subscribers.
  The exporter lives in `@forceps/lockgate-otel`, so core has no OpenTelemetry dependency.
- The journal has a `formatVersion`. An unknown version is rejected.
- Every run and tool call has a stable id. The host can pass its trace context.

## Consequences

- Events are designed in v0.1, before any executor. Adding them later would
  change every interface.
- The journal holds tool inputs and outputs. Hosts that store it must treat it
  as sensitive data. Redaction is a subscriber's job, not the journal's.
- The journal format is frozen at v1.0 together with `ToolDescriptor`.
