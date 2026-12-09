# 0013. The QuickJS executor: one WebAssembly instance per run

Status: accepted
Date: 2026-12-09

## Context

The first executor runs QuickJS compiled to WebAssembly inside the host's
process. Trying it against hostile scripts showed three things:

- With QuickJS's default stack limit, endless recursion in a script overflows
  the WebAssembly stack and throws in the host.
- Data nested 100,000 levels deep overflows that stack even with a limit, inside
  `JSON.stringify`.
- Without a deadline, one slow regular expression ran for 51 seconds and blocked
  the host for all of it.

After a crash the instance cannot be cleaned up: QuickJS aborts when it is freed
with objects still alive.

## Decision

- **One WebAssembly instance per run.** It costs about 2 ms. Runs share no
  memory, and a crashed instance is dropped, not repaired.
- **Nothing is disposed by hand.** A run can end with promises pending in the
  guest. The garbage collector frees the whole instance. Memory stayed flat over
  1,200 runs in a test.
- **The guest stack is 128 KB.** Recursion then fails inside QuickJS. A crash of
  the instance is caught at every entry into it and fails the run.
- **Time is limited twice.** QuickJS's interrupt handler stops computation; a
  host timer stops a wait for a tool call.
- **The clock is frozen and `Math.random` is seeded.** Core passes `startedAt`
  and `runId` in the `RunRequest`; both are the same when a run resumes. Without
  this, replay breaks on the first script that reads the time.
- **The conformance suite lives in `@forceps/lockgate-testkit`** and tests each of these
  points. Test files may import testkit; Biome allows that one exception.

## Consequences

- A script blocks the host's thread until the time limit. Hosts that run code
  for untrusted users should use a worker or a separate process. An executor
  that does this itself is a later step.
- A script cannot measure elapsed time: the clock does not move.
- When a run resumes, its console output from before the pause is recorded a
  second time.
