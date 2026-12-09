# 0017. The MCP adapter and approval through the client

Status: accepted
Date: 2026-12-09

## Context

Many hosts already speak MCP as a client. One adapter that serves the code tool
over MCP reaches all of them. MCP also has elicitation: a server can ask the
person at the client a question in the middle of a tool call. This fits
lockgate's `ask` decisions, which come up in the middle of a script.

## Decision

- **`mcpServer(code, options)` returns the MCP SDK's low-level `Server`** with
  one tool. The low-level class is used because it takes lockgate's JSON Schema
  unchanged. The host connects it to any transport.
- **A completed run returns JSON text. A failed run returns `isError`** with the
  message and the code excerpt.
- **Approval has three settings.** No setting denies. A function answers in the
  host's process. `"ask-client"` asks the person at the client by elicitation.
- **`"ask-client"` is never the default.** The answer comes from a program the
  host may not control. Only an explicit accept allows the call. A decline, a
  cancel, and a client without elicitation all deny.
- **The suspend-and-resume loop moved to core** as `runToEnd`, with the `Approve`
  and `FinishedRun` types. Both adapters use it.
- **`lockgate/mcp-server` re-exports the package.** `lockgate/mcp` stays the MCP
  source.

## Consequences

- lockgate can now sit between MCP servers and an MCP client: `mcp()` loads the
  tools, `mcpServer()` serves one typed code tool in their place.
- The tool list is fixed when the server starts. Tools added to the registry
  later change the description, but the client is not notified.
- Results are text only. A script cannot return an image to the client.
- There is no ready-made command-line program. The host writes the few lines
  that build the registry and connect a transport.
