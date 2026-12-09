# Examples

One runnable example per adapter. Each one gives a model the same small billing
API, [`shared/billing.ts`](shared/billing.ts), and asks it the same question:
which customers owe more than 5,000 in overdue invoices, and send each of them a
reminder. Reads run at once. Each reminder asks you in the terminal first.

Build the packages once, from the root of the repository:

```sh
pnpm install
pnpm build
```

Then run one example. They print every step of the run as it happens.

| Example                                                | Run                                                  | Needs                                    |
| ------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------- |
| [Vercel AI SDK](ai-sdk.ts)                             | `pnpm --filter lockgate-examples ai-sdk`             | `AI_GATEWAY_API_KEY`                     |
| [Anthropic SDK](anthropic.ts)                          | `pnpm --filter lockgate-examples anthropic`          | `ANTHROPIC_API_KEY`                      |
| [OpenAI SDK](openai.ts)                                | `pnpm --filter lockgate-examples openai`             | `OPENAI_API_KEY`                         |
| [OpenAI Agents SDK](openai-agents.ts)                  | `pnpm --filter lockgate-examples openai-agents`      | `OPENAI_API_KEY`                         |
| [LangChain.js](langchain.ts)                           | `pnpm --filter lockgate-examples langchain`          | `ANTHROPIC_API_KEY`                      |
| [MCP server](mcp-server.ts)                            | see below                                            | Nothing: the MCP client brings the model |
| [Your API over HTTP with OAuth](openapi-mcp-server.ts) | `pnpm --filter lockgate-examples openapi-mcp-server` | An OpenAPI document and an OAuth server  |
| [Search mode](search-mode.ts)                          | `pnpm --filter lockgate-examples search`             | `ANTHROPIC_API_KEY`                      |
| [Direct tools](direct-tools.ts)                        | `pnpm --filter lockgate-examples direct`             | `ANTHROPIC_API_KEY`                      |

`MODEL` picks another model, for example `MODEL=claude-opus-5-5`.

## Full apps

Three projects of their own, with the same support desk agent and the same shop data.
They install with npm on the published package:

| App                                    | Run                                             | Needs                           |
| -------------------------------------- | ----------------------------------------------- | ------------------------------- |
| [Vercel AI SDK](ai-sdk-app)            | `cd ai-sdk-app && npm install && npm run demo`  | Nothing: it has an offline demo |
| [OpenAI SDK](openai-sdk-app)           | `cd openai-sdk-app && npm install && npm start` | Your `OPENAI_API_KEY` in `.env` |
| [MCP server you already have](mcp-app) | `cd mcp-app && npm install && npm start`        | Your `OPENAI_API_KEY` in `.env` |

## MCP server

The server speaks MCP over stdio. Add it to Claude Code, or any MCP client:

```sh
claude mcp add billing -- node /absolute/path/to/lockgate/examples/mcp-server.ts
```

Then ask the client the question above. It approves each reminder through MCP
elicitation.

## Search mode

[`search-mode.ts`](search-mode.ts) puts the billing tools in an API of 158 tools,
[`shared/large-api.ts`](shared/large-api.ts). It prints the size of the prompt with
every type and in search mode, then lets the model look up what it needs.

## Direct tools

[`direct-tools.ts`](direct-tools.ts) uses the same 158 tools in search mode, with
the billing tools as direct tools. It asks two questions: one lookup, which the
model answers with one direct call, and the question above, which it answers
with a script, without a search.
