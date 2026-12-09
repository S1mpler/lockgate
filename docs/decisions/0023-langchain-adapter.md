# 0023. The LangChain adapter: an error message, not a thrown error

Status: accepted
Date: 2026-12-09

## Context

A LangChain tool is called in several ways: by an agent from `createAgent`, by
a LangGraph `ToolNode`, or by the host's own loop after `model.bindTools`. When
the call carries a tool call, LangChain wraps the result in a tool message.
A tool message has a `status` that can be `"error"`. What happens to a thrown
error differs between these ways.

## Decision

- **`langchainTool(code, options)` returns one structured tool** with lockgate's
  JSON schema. It depends on `@langchain/core` only, as a peer dependency, so it
  works with LangChain and with LangGraph.
- **A failed run does not throw.** The text starts with `Error:`. When there is
  a tool call, the tool returns a tool message with `status: "error"` itself.
  The model gets the same text however the tool is called.
- **The run's `context` is the host context by default.** A `context` option can
  derive something else from the run's config, for example the thread id.
- **A completed run returns JSON text**, like the other adapters, so a string
  value arrives in quotes.
- **LangGraph's `interrupt` is not used.** lockgate asks about one call inside a
  script, through `approve`.

## Consequences

- The adapter passes the adapter conformance suite twice: called with a tool
  call, and called directly with the input.
- Approval across requests is not built here. LangGraph can pause a graph with
  `interrupt` and a checkpointer, and that is the place to connect
  `startCall` and `resumeCall` later.
- The end-to-end test runs a real agent from `createAgent` on LangChain's fake
  model. No test calls a real model.
- Middleware that retries or reports tool errors by catching exceptions does
  not see lockgate's failures. It must look at the message status.
