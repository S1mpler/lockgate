# Agent frameworks

`codeMode()` returns a code tool in no framework's format. An adapter turns it
into the tool type of your framework. Every adapter keeps the same contract:

- the model sees lockgate's prompt and input schema, unchanged;
- a completed run gives the model the script's value;
- a failed run gives the model the message, the line and the code around it, so
  it can fix its script;
- `approve` answers calls that need a person; without it they are denied;
- `approvePlan`, if you give it, answers the whole plan of a script once, before
  it runs ([dry runs](/guide/policies#dry-runs-and-approved-plans));
- `context` reaches your tools and policy, and `onRun` receives every finished
  run.

All examples below start from the same `code`:

```ts
const code = codeMode({ registry, executor: quickjs(), policy: defaultPolicy() });
```

## Vercel AI SDK

```ts
import { generateText, stepCountIs } from "ai";
import { aiSdkTool } from "@forceps/lockgate/ai-sdk";

await generateText({
  model,
  prompt: "Which customers have overdue invoices?",
  tools: { code: aiSdkTool(code) },
  stopWhen: stepCountIs(10),
});
```

Works with `generateText`, `streamText` and agents. Needs `ai` version 7.
[More](/packages/adapter-ai-sdk)

## Anthropic SDK

```ts
import Anthropic from "@anthropic-ai/sdk";
import { anthropicTool } from "@forceps/lockgate/anthropic";

const codeTool = anthropicTool(code);
const client = new Anthropic();

const message = await client.beta.messages.toolRunner({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  tools: [codeTool.runnable],
  messages: [{ role: "user", content: "Which customers have overdue invoices?" }],
});
```

Use `codeTool.definition` and `codeTool.handle` in a loop of your own.
[More](/packages/adapter-anthropic)

## OpenAI SDK

```ts
import OpenAI from "openai";
import { openaiTool } from "@forceps/lockgate/openai";

const codeTool = openaiTool(code);
const client = new OpenAI();

const response = await client.responses.create({
  model,
  tools: [codeTool.responses.definition],
  input,
});
// for each function_call item: await codeTool.responses.handle(call)
```

Serves the Responses API and Chat Completions. [More](/packages/adapter-openai)

## OpenAI Agents SDK

```ts
import { Agent, run } from "@openai/agents";
import { openaiAgentsTool } from "@forceps/lockgate/openai-agents";

const agent = new Agent({
  name: "Billing",
  instructions: "Answer questions about invoices.",
  tools: [openaiAgentsTool(code)],
});

await run(agent, "Which customers have overdue invoices?");
```

[More](/packages/adapter-openai-agents)

## LangChain and LangGraph

```ts
import { createAgent } from "langchain";
import { langchainTool } from "@forceps/lockgate/langchain";

const agent = createAgent({ model, tools: [langchainTool(code)] });

await agent.invoke({
  messages: [{ role: "user", content: "Which customers have overdue invoices?" }],
});
```

Also works in a LangGraph `ToolNode` and with `model.bindTools`.
[More](/packages/adapter-langchain)

## Any MCP client

Serve the code tool as an MCP server to Claude Code, Claude Desktop, Cursor or
any agent with an MCP client:

```ts
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { mcpServer } from "@forceps/lockgate/mcp-server";

const server = mcpServer(code, { name: "acme-tools" });
await server.connect(new StdioServerTransport());
```

With `approve: "ask-client"`, the person at the client approves calls through
MCP elicitation. With `approvePlan: "ask-client"`, they approve the whole plan of
a script at once. [More](/packages/adapter-mcp)

## With direct tools

When `codeMode` gets [`direct`](/guide/direct-tools), use the plural function of
your adapter. It returns the code tool and every direct tool, with the same
options:

| Single code tool         | Code tool and direct tools |
| ------------------------ | -------------------------- |
| `aiSdkTool(code)`        | `aiSdkTools(code)`         |
| `anthropicTool(code)`    | `anthropicTools(code)`     |
| `openaiTool(code)`       | `openaiTools(code)`        |
| `openaiAgentsTool(code)` | `openaiAgentsTools(code)`  |
| `langchainTool(code)`    | `langchainTools(code)`     |
| `mcpServer(code)`        | `mcpServer(code)`          |

```ts
const tools = anthropicTools(code, { approve });

await client.beta.messages.toolRunner({ model, max_tokens, tools: tools.runnables, messages });
```

## Runnable examples

Every adapter has a runnable example that gives a model the same billing API.
See [Runnable examples](/examples/).

## Another framework

Write an adapter of your own on top of `code.execute` and `code.resume`, or
`runToEnd` from core, and check it with the
[adapter conformance suite](/guide/testing#an-adapter-of-your-own).
