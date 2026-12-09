# 0016. The AI SDK adapter and what every adapter does

Status: accepted
Date: 2026-12-09

## Context

`codeMode()` returns a `CodeTool` in no framework's format. A run of it ends in
one of three ways: completed, failed or suspended. A framework's tool has only
two: a result or an error. The first adapter decides how the three map to the
two, and later adapters should do the same.

## Decision

- **An adapter is one function**, `aiSdkTool(code, options)`. It takes the
  description and the input schema from the `CodeTool` unchanged.
- **A completed run returns the script's value.** Nothing is wrapped around it.
- **A failed run throws.** The AI SDK turns a thrown error into a tool error
  that the model reads in its next step. The message carries the line and the
  code excerpt. A test runs `generateText` with a mock model and confirms the
  model receives a type error and then fixes the script.
- **A suspended run is answered inside the tool call.** The adapter calls the
  host's `approve` function and resumes, in a loop, until the run ends. With no
  `approve`, the answer is deny: fail closed.
- **The AI SDK's own tool approval is not used.** It decides before a tool
  runs. lockgate's question comes up in the middle of a script, about one call
  inside it.
- **`onRun` gives the host the journal.** The model sees only the value or the
  error.
- **`ai` is a peer dependency**, version 7.

## Consequences

- `approve` blocks the tool call. A web application that must ask a person in a
  later request cannot use it yet.
- The suspend-and-resume loop lived in this package at first. It moved to core
  as `runToEnd` with the second adapter. See [0017](0017-mcp-adapter.md).
- The list of what every adapter does is in the [roadmap](../roadmap.md#adapters).
