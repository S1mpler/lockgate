# Direct tools

A script pays off when a task takes several calls or returns much data. For one
small call it is overhead: the model writes code, the code is type-checked, and
a sandbox starts, to do what one tool call does.

With `direct`, the model can also call the tools you choose directly, next to
the code tool. It picks per task: a direct call for one lookup, code for the
rest.

```ts
const code = await codeTool({ tools, direct: ["billing", "crm.getCustomer"] });

code.direct; // billing_listInvoices, billing_sendReminder, crm_getCustomer
```

## Choosing the tools

`direct` takes one of:

| Value                               | Direct tools                              |
| ----------------------------------- | ----------------------------------------- |
| `"all"`                             | Every tool in the registry                |
| `["billing", "crm.getCustomer"]`    | The tools and namespaces with these names |
| `(tool) => tool.effects === "read"` | The tools the function picks              |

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

`toModel` on the tool says what the model reads. Your code and your UI get the
whole output:

```ts
const searchPositions = defineTool({
  name: "fleet.searchPositions",
  description: "Search vessel positions in an area.",
  effects: "read",
  input: z.object({ area: z.string() }),
  output: z.object({ positions: z.array(position) }),
  toModel: ({ positions }, { area }) =>
    `${positions.length} positions in ${area}, shown on the map.`,
  invoke: ({ area }) => fleet.search(area),
});
```

It applies to a direct call only. A script that calls the tool gets the whole
output, because filtering it is what the script is for. Keep `toModel` a pure
function of the output and the input: a framework may ask for the model's
reading again in a later request.

`limits.maxDirectOutputBytes` is the limit on what the model reads of a direct
call. It defaults to `maxOutputBytes`, 64 KiB. With `toModel`, the limit
applies to the summary, and the whole output is limited only by
`maxToolOutputBytes`:

```ts
codeTool({ tools, direct, limits: { maxDirectOutputBytes: 16 * 1024 } });
```

| Framework     | Where the whole output is                                      |
| ------------- | -------------------------------------------------------------- |
| Vercel AI SDK | The tool's output. The model's reading is its `toModelOutput`. |
| Others        | `value` of the run in `onRun`; `modelValue` is the summary.    |

## What stays the same

A direct call is a run with one tool call:

- it passes the same **policy** and the same input validation;
- it is recorded in a **journal** of the same format, with the executor `direct`;
- it can **wait for a person**, and `code.resume` continues it;
- the time limit and the output limits apply.

No code runs, so no sandbox starts. A result too large for the model, with no
`toModel` to shorten it, becomes an error that tells it to call the tool from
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
