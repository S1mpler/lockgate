# 0027. Direct tools: one call without a script

Status: accepted
Date: 2026-12-09

## Context

A script pays off when a task takes several calls or returns much data. For one
call whose whole result the model wants, it is overhead: the model writes code,
the code is type-checked, and a sandbox starts, to do what one tool call does.
[The benchmarks](../benchmarks.md) show it. And in search mode, a task on the
tools an agent uses all the time still starts with a search turn.

The host cannot choose between tool calling and code up front, because the right
choice depends on the task, and only the model sees the task. So the model must
be able to choose, call by call, and lockgate must keep its guarantees either way.

## Decision

- **`codeMode({ direct })`** names the tools the model may also call directly:
  `"all"`, names of tools and namespaces, or a function. `code.direct` holds them,
  each with a name, a description, an input schema, `run` and `resume`.
- **The model chooses.** The prompt of the code tool says when to call directly
  (one call, the whole result wanted) and when to write code (several calls, or
  part of a large result).
- **A direct call is a run with one tool call.** It passes the same policy and
  the same input validation, and it is recorded in a journal of the same format,
  with the executor `direct`. The journal holds the script that makes the same
  call, so `code.resume` continues a direct call that waited for a person, and
  every tool that reads journals keeps working.
- **No code runs in a direct call,** so no sandbox starts. The executor stays the
  boundary for code. The time limit and the output limits apply.
- **A result too large for the model becomes an error that points to the code
  tool:** call the tool there and return only the part you need.
- **Nothing is described twice.** The `.d.ts` in the prompt keeps the result
  type of a direct tool, which a tool definition cannot carry, and refers to the
  direct tool for the rest. The type check still uses the full types.
- **In search mode the prompt shows the direct tools,** so a script on them
  needs no search.
- **The model calls `billing.listInvoices` as `billing_listInvoices`,** because
  providers do not accept dots in tool names. Two tools with the same such name,
  a name over 64 characters, or the name of the code tool are refused with an
  error that names the tool.
- **Adapters get a second function** that returns the code tool with the direct
  tools: `aiSdkTools`, `anthropicTools`, `openaiTools`, `openaiAgentsTools`,
  `langchainTools`. `mcpServer` lists them without a change. The adapter
  conformance suite tests direct calls.
- **`runToEnd` and `startCall` take the model's input** instead of a script, so
  one code path runs both kinds of tool. `GateTool` is the type both share.

## Consequences

- With direct tools and search mode, every benchmark task on a 158-tool API
  takes two turns and under 2,000 input tokens.
- On a small API direct tools cost tokens: their definitions are sent next to
  the code tool's prompt. They save the script, not the prompt.
- The host picks the direct tools. Picking them from what past journals show an
  agent calls most can come later, on the same option.
- A direct call of a tool that changes something has made the change even when
  its result is too large to return.
- Adapters outside this repository that call `runToEnd(code, script)` or
  `startCall(code, id, script)` must pass `{ code: script }`.
