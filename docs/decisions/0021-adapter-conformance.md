# 0021. The adapter conformance suite: one driver per framework

Status: accepted
Date: 2026-12-09

## Context

Every adapter promises the same five things, listed in the roadmap. Each
adapter had its own tests for them, written by hand. Nothing made a new adapter
cover all five, and the tests could drift apart.

The frameworks report results in different shapes: a flag for Anthropic and
MCP, text that starts with `Error:` for OpenAI, a thrown error for the AI SDK.

## Decision

- **`describeAdapterConformance(connect)` is in `@forceps/lockgate-testkit`**, next to
  the executor suite.
- **The suite owns the host.** It builds the code tool with the fake executor,
  one tool that reads and one that writes, and the host options. The adapter
  under test receives them unchanged.
- **The adapter's test file writes a driver.** It returns the description and
  input schema the framework shows the model, and a `call(script)` function
  that reports what the model receives as `value` or `error`.
- **The abort test looks at `onRun`, not at what the model receives.** Some
  frameworks reject the call when it is aborted. All of them must stop the run.
- **All four adapters run it.** OpenAI runs it twice, for the Responses API and
  for Chat Completions.

## Consequences

- A new adapter is correct when it passes the suite. This is the definition for
  the v0.5 adapters and for adapters written outside this repository.
- The suite does not cover approval across requests. `start` and `resume` have
  a different shape in each adapter and keep their own tests.
- The adapters' own test files still test the same points in their framework's
  exact shapes. Some of these tests now repeat the suite.
- The suite checks an adapter through a driver, so a wrong driver can hide a
  fault. The drivers are short for this reason.
