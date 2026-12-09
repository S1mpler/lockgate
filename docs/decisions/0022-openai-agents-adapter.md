# 0022. The OpenAI Agents adapter: a strict function tool

Status: accepted
Date: 2026-12-09

## Context

The OpenAI Agents SDK runs the loop itself. An agent has a list of tools, and a
function tool has an `execute` function. The SDK gives each call a run context
that the host chose, and an abort signal. When `execute` throws, the model
receives "An error occurred while running the tool." and nothing else.

## Decision

- **`openaiAgentsTool(code, options)` returns one function tool**, made with the
  SDK's own `tool()`.
- **A failed run is text that starts with `Error:`**, like in the OpenAI
  adapter. The tool does not throw, because the SDK would hide the message, the
  line and the code from the model.
- **The run context is the host context by default.** Both mean the same thing:
  the user and the tenant, kept away from the model. A `context` option can
  derive something else from it.
- **The tool is strict.** The SDK's types tie `strict: false` to a schema that
  allows extra properties. lockgate's schema does not allow them and fits strict
  mode unchanged. The OpenAI adapter sets `strict: false`; the model sees the
  same schema in both.
- **The SDK's `needsApproval` is not used.** It asks before the tool runs.
  lockgate asks about one call inside a script, through `approve`.
- **`@openai/agents` is a peer dependency**, from 0.23 and below 1.

## Consequences

- The adapter passes the adapter conformance suite.
- Approval across requests is not built here. The SDK can stop a run only
  before a tool starts, not in the middle of one. It needs the same marker and
  stop design as the AI SDK adapter.
- The SDK is at version 0. A new minor version can break the adapter.
- The end-to-end test runs a real agent on a model written for the test. No
  test calls the real API.
