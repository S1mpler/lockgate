# 0018. The Anthropic adapter: one tool, two ways to run it

Status: accepted
Date: 2026-12-09

## Context

Projects use the Anthropic SDK in two ways. Some write the loop themselves:
call the model, run the `tool_use` blocks, send `tool_result` blocks back. Others
use the SDK's tool runner, which does the loop for them and is in beta.

## Decision

- **`anthropicTool(code, options)` returns both forms.** `definition` and
  `handle` serve a loop of your own and use only the stable API. `runnable`
  serves the tool runner.
- **`handle` never throws for a failed run.** It returns a `tool_result` with
  `is_error: true`, so a loop that runs several tool calls in parallel keeps
  every result.
- **`runnable` throws the SDK's `ToolError`** for a failed run. The runner turns
  it into the same error result, without an "Error:" prefix.
- **A completed run is JSON text**, like the MCP adapter. The Anthropic API takes
  text or content blocks as a tool result, not arbitrary JSON.
- **The adapter does not call the API.** It sets no model, no beta header and no
  thinking setting. Those stay the host's choice.
- **`@anthropic-ai/sdk` is a peer dependency**, version 1.

## Consequences

- The tool runner path depends on a beta part of the SDK. If it changes, only
  `runnable` is affected.
- The end-to-end test runs the real tool runner against a mocked HTTP API. No
  test calls the real API.
- The adapter does not set `strict` or `eager_input_streaming` on the tool. The
  host can add them by spreading `definition`.
