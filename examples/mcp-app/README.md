# lockgate over an MCP server you already have

The same support desk agent as the other apps, with the same shop and data. Here
the shop's tools live on an MCP server, as they do in a project that already has
one. lockgate connects to the server as a client, turns its tools into one typed
API, and gives the model a single `code` tool over it. The server does not change.

The model runs on the OpenAI SDK, but the MCP part is the same with any adapter.

## Run it

Use Node 22.18 or later: it runs the TypeScript directly.

```sh
cd examples/mcp-app
npm install
cp .env.example .env
```

Put your key in `.env` as `OPENAI_API_KEY=sk-...`, or copy the `.env` of
`openai-sdk-app`. Git ignores `.env`. Then:

```sh
npm start
```

`npm start` starts the MCP server itself, over stdio. Things to ask:

- Refund Globex's damaged orders.
- Which customer has spent the most on delivered orders?
- Delete Initech. (The policy refuses it, and the model says so.)

Each finished run leaves its journal in `runs/<run id>.json`.

## How it is built

Read [`src/main.ts`](src/main.ts) first. It is the whole integration, in four steps:
`mcp(...)` connects to the server and declares what each tool does, `codeMode`
makes one code tool over them, `openaiTool` adapts it to the OpenAI SDK, and a
plain Responses API loop uses it.

| File                                             | What it is                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| [`server/shop-server.ts`](server/shop-server.ts) | The MCP server your project already has. lockgate does not change it   |
| [`src/terminal.ts`](src/terminal.ts)             | The chat prompt, the approval question and the printed scripts          |
| [`src/journal.ts`](src/journal.ts)               | Saves the journal of each finished run                                  |

Two things matter when the tools come from MCP:

- **Effects.** lockgate does not trust a server's `readOnlyHint` or
  `destructiveHint`: a server could call its delete tool read-only. A tool you do
  not declare counts as a write, so it asks before every call. Declare what you
  know in `effects`, by the tool's MCP name. To believe the server's hints
  instead, pass `trustEffectHints: true`.
- **Output types.** lockgate type-checks each script against the API before it
  runs. A tool with an `outputSchema` gets a typed result; a tool without one
  returns `unknown`, and the model has to check its shape first. The example
  server declares one for each tool and returns `structuredContent`.

Scripts call a tool by its MCP name in camel case under the namespace:
`find-customers` becomes `codemode.shop.findCustomers`.

For a remote server, pass its URL instead of a transport, with any headers it needs:

```ts
const shop = mcp("https://shop.example.com/mcp", {
  namespace: "shop",
  headers: { Authorization: `Bearer ${process.env.SHOP_TOKEN}` },
  effects: { "find-customers": "read" },
});
```
