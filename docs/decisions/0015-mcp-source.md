# 0015. The MCP source

Status: accepted
Date: 2026-12-09

## Context

MCP tools differ from tools written in code in three ways: their names are free
text, their effects are at best hints from the server, and their results are
content blocks made for a model to read.

## Decision

- **Names become JavaScript paths.** The namespace is the server's name unless
  the host passes one. A name that is not an identifier becomes camel case. Dots
  and slashes become nested namespaces. Two tools that end up with the same name
  are an error, not a silent overwrite.
- **Effects fail closed.** Every tool is `write` with `effectsSource: "assumed"`
  unless the host declares its effect or sets `trustEffectHints`. With trusted
  hints, `readOnlyHint` gives `read` and `destructiveHint` gives `destructive`
  or `write`. A tool with no hint stays assumed. The MCP specification's own
  default, destructive unless stated, is not used: it would refuse every tool.
- **Results are unwrapped for code.** Structured content is returned as it is.
  Content that is only text is returned as a string, or parsed when it is JSON.
  A result marked as an error throws with the server's message.
- **The source owns the connection.** It connects on the first `load`, keeps the
  client for calls, and has a `close` method. `ToolSource` in core is unchanged.
- **The package uses the official MCP SDK.** The host can pass any of its
  transports. The SDK requires Zod, so this package depends on it. Core still
  does not.

## Consequences

- A new MCP server needs one line of configuration before its read tools run
  without approval.
- Tools that return images or other binary content reach the script as the raw
  content blocks. This is not useful yet.
- There is no reconnect. If the connection drops, calls fail until the host
  builds a new source.
- A server's tool list is read once. Changes on the server are not picked up.
