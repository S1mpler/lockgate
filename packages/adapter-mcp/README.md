# @forceps/lockgate-adapter-mcp

Serves the lockgate code tool as an MCP server. Any MCP client can then use it:
Claude Code, Claude Desktop, Cursor, or an agent framework with an MCP client.

```ts
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { mcpServer } from "@forceps/lockgate-adapter-mcp";

const server = mcpServer(code, { name: "acme-tools" });
await server.connect(new StdioServerTransport());
```

`code` is what `codeMode()` returns. `mcpServer` returns a `Server` from the MCP
SDK, so every transport of the SDK works: stdio, Streamable HTTP, in-memory.

The client sees one tool, `code`, instead of all your tools. Its description
holds the typed API, and the model writes a script against it.

## What the client receives

- **A completed run:** the script's value as JSON text.
- **A failed run:** an error result with the message, the line and the code
  around it. This covers type errors, runtime errors, denied calls and limits.

## Approvals

When lockgate's policy answers `ask` for a tool call, the run pauses. You choose
who answers:

- **Nobody (the default):** the call is denied, and the script receives an error
  it can handle.
- **Your own function:**

  ```ts
  mcpServer(code, { approve: async (pending) => ({ kind: "allow" }) });
  ```

- **The person at the client**, through MCP elicitation:

  ```ts
  mcpServer(code, { approve: "ask-client" });
  ```

  The client shows the tool name, its effect and its input, and the person
  accepts or declines. Anything but an accept is a no. A client that does not
  support elicitation gets a no as well.

Use `"ask-client"` only when you trust the client to show the question to a
person. A client you do not control can accept on its own.

## Host context and run logs

```ts
mcpServer(code, {
  context: ({ authInfo, sessionId }) => ({ user: authInfo }),
  onRun: (run) => auditLog.write(run.journal),
});
```

`context` reaches your tools and policy rules, never the sandbox. `onRun`
receives every finished run with its journal.
