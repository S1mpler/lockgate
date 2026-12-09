# Search mode

By default the code tool's prompt holds the type of every tool. That is what
makes the model's first script right, but it grows with the API: with 158 tools
it is about 32,000 tokens, sent again on every turn.

Search mode keeps the prompt small. It shows only the namespaces, how many
tools each has, and one function to look up the rest.

```ts
const code = codeMode({
  registry,
  executor: quickjs(),
  policy: defaultPolicy(),
  api: "search",
});
```

## How a run goes

1. The model writes a short script that searches:

   ```ts
   return await codemode.searchTools({ query: "invoices reminder" });
   ```

   It receives the `.d.ts` of the tools that match, best match first.

2. It reads the declarations and writes the script that calls the tools.

The search is a tool call like any other. The policy decides it, as a `read`,
and the journal records it. The type check still sees every tool, so a wrong
call gets a precise error even for a tool the model never searched.

## What it costs

One more model turn, and far fewer tokens. In
[the benchmarks](/project/benchmarks) with 158 tools, every task needs 92% to 97%
fewer input tokens than classic tool calling, the single lookup included.

| Mode                                         | Turns | Input tokens |
| -------------------------------------------- | ----: | -----------: |
| Classic tool calling                         |     4 |       65,877 |
| lockgate, full API                           |     2 |       32,820 |
| lockgate, search mode                        |     3 |        2,064 |
| lockgate, search mode + direct billing tools |     2 |        1,902 |

_The task: remind every customer with overdue invoices._

## When to use it

- **Full API (the default):** up to a few dozen tools. The model writes the
  right script in its first turn.
- **Search mode:** large APIs, many MCP servers, or tools that change often.
- **Search mode with [direct tools](/guide/direct-tools):** a large API where an
  agent uses a few tools most of the time. Their types are in the prompt, so a
  script on them needs no search.

See [decision 0026](/project/decisions/0026-search-mode) for the design and the
[search mode example](https://github.com/S1mpler/lockgate/blob/main/examples/search-mode.ts)
for a runnable one.
