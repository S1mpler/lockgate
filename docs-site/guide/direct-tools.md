# Direct tools

A script pays off when a task takes several calls or returns much data. For one
small call it is overhead: the model writes code, the code is type-checked, and
a sandbox starts, to do what one tool call does.

With `direct: true` on a tool, the model can also call that tool directly, next
to the code tool. It picks per task: a direct call for one lookup, code for the
rest.

```ts
const getCustomer = defineTool({
  name: "crm.getCustomer",
  description: "Get a customer by id.",
  effects: "read",
  input: z.object({ id: z.string() }),
  direct: true,
  invoke: ({ id }) => crm.customers.get(id),
});

const code = await codeTool({
  tools: [
    getCustomer,
    mcp("https://billing.example.com/mcp", { namespace: "billing", direct: true }),
  ],
});

code.direct; // crm_getCustomer, billing_listInvoices, billing_sendReminder
```

## Choosing the tools

Whether a tool is direct is a fact of the tool, so you say it where the tool
comes from. `codeTool` has no option for it.

| Where                            | Value                    | Direct tools             |
| -------------------------------- | ------------------------ | ------------------------ |
| `defineTool({ ... })`            | `direct: true`           | That tool                |
| `mcp(url, { ... })`              | `direct: true`           | Every tool of the server |
| `openapi(document, { ... })`     | `direct: ["getInvoice"]` | The operations named     |
| `fromAiSdkTools(tools, { ... })` | `direct: ["getVessel"]`  | The tools named          |

Every source takes `true` or a list of names, also `fromLangChainTools` and
`fromOpenAIAgentsTools`. The names are the ones the source knows the tools by:
the MCP name, the `operationId` or `"GET /invoices"` of an OpenAPI operation,
the name the tool has in the framework. A framework source warns about a name
that matches no tool.

The model calls `billing.listInvoices` as `billing_listInvoices`, because
providers do not accept dots in tool names. A name that collides with another
tool or the code tool, or one over 64 characters, is refused with an error that
names the tool.

## Giving them to the model

The function of every adapter returns the code tool together with the direct
tools, so nothing changes in your agent:

| Framework         | Function                  | Returns                                                      |
| ----------------- | ------------------------- | ------------------------------------------------------------ |
| Vercel AI SDK     | `aiSdkTools(code)`        | A record of tools for `tools`                                |
| Anthropic SDK     | `anthropicTools(code)`    | `definitions`, `runnables`, `handle`                         |
| OpenAI SDK        | `openaiTools(code)`       | `responses` and `chat`, each with `definitions` and `handle` |
| OpenAI Agents SDK | `openaiAgentsTools(code)` | An array of agent tools                                      |
| LangChain         | `langchainTools(code)`    | An array of structured tools                                 |
| MCP server        | `mcpServer(code)`         | Lists them without a change                                  |

```ts
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";

await generateText({
  model,
  prompt: "How many invoices does customer cus-007 have?",
  tools: aiSdkTools(code), // code, billing_listInvoices, billing_sendReminder, ...
  stopWhen: stepCountIs(10),
});
```

`approve`, `context` and `onRun` apply to the direct tools as they do to the
code tool.

## A large result

A direct tool often exists for the UI: its result feeds a map or a table, and
the model needs only a summary. Two things serve that.

`forModel` on the tool says what the model reads. Your code and your UI get the
whole output:

```ts
const searchPositions = defineTool({
  name: "fleet.searchPositions",
  description: "Search vessel positions in an area.",
  effects: "read",
  input: z.object({ area: z.string() }),
  output: z.object({ positions: z.array(position) }),
  direct: true,
  forModel: ({ positions }, { area }) =>
    `${positions.length} positions in ${area}, shown on the map.`,
  invoke: ({ area }) => fleet.search(area),
});
```

It applies to a direct call only. A script that calls the tool gets the whole
output, because filtering it is what the script is for. Keep `forModel` a pure
function of the output and the input: a framework may ask for the model's
reading again in a later request.

`sandbox.maxDirectOutput` is the limit on what the model reads of a direct
call. It defaults to `maxOutput`, 64 KiB. With `forModel`, the limit
applies to the summary, and the whole output is limited only by
`maxToolOutput`:

```ts
codeTool({ tools, sandbox: { maxDirectOutput: "16kb" } });
```

| Framework     | Where the whole output is                                      |
| ------------- | -------------------------------------------------------------- |
| Vercel AI SDK | The tool's output. The model's reading is its `toModelOutput`. |
| Others        | `value` of the run in `onRun`; `modelValue` is the summary.    |

## What stays the same

A direct call is a run with one tool call:

- it passes the same **rules** and the same input validation;
- it is recorded in a **journal** of the same format, with the executor `direct`;
- it can **wait for a person**, and `code.resume` continues it;
- the time limit and the output limits apply.

No code runs, so no sandbox starts. A result too large for the model, with no
`forModel` to shorten it, becomes an error that tells it to call the tool from
the code tool and return only the part it needs.

You can also run a direct tool yourself:

```ts
const [listInvoices] = code.direct;
const result = await listInvoices.run({ customerId: "acme" });
```

## What it costs

Direct tools save the script, not the prompt: their definitions are sent next to
the code tool's prompt on every turn. On a small API that costs tokens. On a
large API in [search mode](/guide/search-mode), the direct tools' types are in
the prompt, so a task on them needs no search turn. In
[the benchmarks](/project/benchmarks), every task on 158 tools then takes two turns
and under 2,000 input tokens.

Pick the tools an agent uses most. See
[decision 0027](/project/decisions/0027-direct-tools) for the design and the
[direct tools example](https://github.com/S1mpler/lockgate/blob/main/examples/direct-tools.ts).
