# @forceps/lockgate-source-mcp

Turns the tools of an MCP server into typed functions a script can call.

```ts
import { createRegistry } from "@forceps/lockgate-core";
import { mcp } from "@forceps/lockgate-source-mcp";

const crm = mcp("https://crm.example.com/mcp", {
  headers: { Authorization: `Bearer ${process.env.CRM_TOKEN}` },
  effects: { "list-customers": "read", "get-customer": "read" },
});

const registry = await createRegistry([crm]);
// later: await crm.close();
```

The token stays in your process. The script never sees it.

## Servers

- A URL connects over Streamable HTTP.
- Any transport from the MCP SDK works too: stdio, WebSocket, in-memory.

```ts
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const files = mcp(new StdioClientTransport({ command: "my-mcp-server" }), { namespace: "files" });
```

## Names

A script calls a tool as `codemode.<namespace>.<tool>`.

| On the server        | In the script              |
| -------------------- | -------------------------- |
| `list_customers`     | `crm.list_customers`       |
| `create-issue`       | `github.createIssue`       |
| `issues/add-comment` | `github.issues.addComment` |

The namespace is the server's own name unless you pass `namespace`.

## Effects: every tool writes until you say otherwise

lockgate's default policy allows reads, asks before writes and refuses
destructive tools. An MCP server can describe its tools with hints, but a hint
is only the server's claim. So by default every MCP tool counts as a write, and
the default policy asks a human before each call.

You have two ways to change that:

- **Declare effects yourself**, by the tool's name on the server. This always wins.

  ```ts
  mcp(url, { effects: { "list-customers": "read", "delete-customer": "destructive" } });
  ```

- **Trust the server's hints**, for a server you run or have reviewed.

  ```ts
  mcp(url, { trustEffectHints: true });
  ```

Each tool records where its effect came from: `declared`, `hinted` or `assumed`.

## Results

- Structured content is returned as it is.
- Text is returned as a string, or parsed if it is JSON.
- A result the server marks as an error throws in the script, with the server's message.
