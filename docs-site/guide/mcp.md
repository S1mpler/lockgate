# MCP servers as tools

`mcp()` loads the tools of an MCP server. The model then calls
them as typed functions inside one script, instead of one tool call each.

```ts
import { codeTool } from "@forceps/lockgate";
import { mcp } from "@forceps/lockgate/mcp";

const crm = mcp("https://crm.example.com/mcp", {
  headers: { Authorization: `Bearer ${process.env.CRM_TOKEN}` },
  effects: { "list-customers": "read", "get-customer": "read" },
});

const code = await codeTool({ tools: [crm] });
// on shutdown: await code.close();
```

The token stays in your process. The script never sees it.

## Transports

- A URL connects over Streamable HTTP.
- Any transport of the MCP SDK works too: stdio, WebSocket, in-memory.

```ts
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const files = mcp(new StdioClientTransport({ command: "my-mcp-server" }), { namespace: "files" });
```

## Names

A script calls a tool as `codemode.<namespace>.<tool>`. The namespace is the
server's own name unless you pass `namespace`.

| On the server        | In the script              |
| -------------------- | -------------------------- |
| `list_customers`     | `crm.list_customers`       |
| `create-issue`       | `github.createIssue`       |
| `issues/add-comment` | `github.issues.addComment` |

`direct: true` lets the model also call every tool of the server
[directly](/guide/direct-tools), next to the code tool. A list of the server's
tool names chooses some of them.

## Effects: every MCP tool writes until you say otherwise

A server can describe its tools with hints, but a hint is only the server's
claim. So by default every MCP tool counts as a `write`, and the
[default rules](/guide/policies#the-default-rules) ask a human before each
call. Change that in one of two ways:

- **Declare effects yourself**, by the tool's name on the server. This always wins:

  ```ts
  mcp(url, { effects: { "list-customers": "read", "delete-customer": "destructive" } });
  ```

- **Trust the server's hints**, for a server you run or have reviewed:

  ```ts
  mcp(url, { trustEffectHints: true });
  ```

Each tool records where its effect came from: `declared`, `hinted` or `assumed`.

After the tools load, `mcp` warns about what to fix: the tools whose effect it
assumed, and names in `effects` the server does not have. The warnings go to
`console.warn`; pass `onWarning` to send them elsewhere, or `() => {}` to
silence them.

```text
[lockgate] MCP server "crm": 3 of 4 tools have no known effect and count as "write", so the default rules ask a human before each: notes.add, customers/delete, archive. Declare them in "effects", or pass "trustEffectHints: true" if you trust the server.
```

## Pins: a tool loads only as you reviewed it

A server can change a tool after you reviewed it. A new description can tell the
model to do something else, and a read-only hint can stop being true. Pins stop
that from reaching the model.

Take the pins once, review the tools, and save them next to your code:

```ts
const crm = mcp(url);
console.log(JSON.stringify(await crm.pins(), null, 2)); // save as crm-pins.json
```

Then pass them:

```ts
import pins from "./crm-pins.json" with { type: "json" };

mcp(url, { pins, effects: { "list-customers": "read" } });
```

A pin is a SHA-256 hash of the tool's name, title, description, schemas and
annotations. With `pins`, a tool loads only if its hash matches. A changed tool,
or a new tool with no pin, does not load:

```text
[lockgate] MCP server "crm": 1 tool changed since the pin and did not load: list-customers (pinned sha256:3f1a…, now sha256:9c02…). Review the change on the server, then update the pin.
```

Without `pins`, every tool loads.

## Results

- Structured content is returned as it is.
- Text is returned as a string, or parsed if it is JSON.
- A result the server marks as an error throws in the script, with the server's
  message.

See the [package page](/packages/source-mcp) for every option.
