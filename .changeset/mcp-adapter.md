---

"@lockgate/adapter-mcp": minor
"@lockgate/adapter-ai-sdk": minor
"@lockgate/core": minor
"lockgate": minor
---

`mcpServer()` serves the code tool to any MCP client, with optional approval through MCP elicitation. `runToEnd`, `Approve` and `FinishedRun` now live in `@lockgate/core`; `@lockgate/adapter-ai-sdk` no longer exports the two types. `lockgate/mcp-server` re-exports the new package.
