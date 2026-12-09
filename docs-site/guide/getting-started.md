# Quick start

This page builds a working code tool in three steps and hands it to a model with
the Vercel AI SDK. Every other framework works the same way; only the last step
changes. See [Agent frameworks](/guide/adapters).

```sh
npm install @forceps/lockgate ai zod
```

## 1. Define your tools

A tool has a dotted name, a description, an effect and an input schema. The
effect tells the rules what the tool can do: `read`, `write` or `destructive`.

```ts
import { defineTool } from "@forceps/lockgate";
import { z } from "zod";

const listCustomers = defineTool({
  name: "crm.listCustomers",
  description: "List customers, optionally by tier.",
  effects: "read",
  input: z.object({ tier: z.enum(["all", "enterprise", "startup"]) }),
  invoke: ({ tier }) => crm.customers.list({ tier }),
});

const listInvoices = defineTool({
  name: "billing.listInvoices",
  description: "List a customer's invoices.",
  effects: "read",
  input: z.object({ customerId: z.string() }),
  invoke: ({ customerId }) => db.invoice.findMany({ where: { customerId } }),
});
```

The name becomes the path in the script: `codemode.crm.listCustomers(...)`.

If your agent already has tools for the AI SDK, LangChain or the OpenAI Agents
SDK, you do not need to write them again. See
[tools you already have](/guide/tools#tools-you-already-have).

## 2. Create the code tool

```ts
import { codeTool, consoleReporter } from "@forceps/lockgate";

const code = await codeTool({
  tools: [listCustomers, listInvoices],
  watch: consoleReporter(), // prints every step of a run, live
});
```

- `tools` takes tools from code and tool sources, such as an [MCP server](/guide/mcp).
- `watch` receives every event of a run. See [Events and the journal](/guide/events).

`codeTool` fills in the rest of the common setup:

- **The sandbox** is QuickJS. See [Sandbox and limits](/guide/sandbox).
- **The rules** are the default ones: reads run, writes ask a person, destructive
  tools are refused. See [Policies and approvals](/guide/policies).
- **The model writes TypeScript**, and it is type-checked against your tools
  before it runs.

Pass `sandbox: { executor }`, `rules` or `check` to replace a default. The other
guides use `codeTool` with the options below.

### The whole shape

Every option of `codeTool` answers one question. Only `tools` is required:

```ts
import { allow, ask, codeTool, consoleReporter, limit } from "@forceps/lockgate";
import { fromAiSdkTools } from "@forceps/lockgate/ai-sdk";
import { mcp } from "@forceps/lockgate/mcp";
import { otel } from "@forceps/lockgate-otel";

const code = await codeTool<Session>({
  tools: [
    searchPositions,
    mcp("https://crm.example.com/mcp"),
    fromAiSdkTools(toolsFor, { namespace: "app", reads: ["getVessel"] }),
  ],
  rules: [
    allow("fleet.*"),
    ask("app.*"),
    limit("app.refund", { per: (session) => session.userId, max: 20, every: "1h" }),
  ],
  show: { table: { description: "A table for the user.", schema: tableSchema } },
  sandbox: { timeout: "20s", memory: "64mb", maxToolCalls: 50 },
  check: "strict",
  prompt: { discovery: "search" },
  store: { limits: redisLimits, resumes: sharedLedger },
  watch: [otel(), consoleReporter()],
});
```

| Option    | The question it answers  | Guide                                                                    |
| --------- | ------------------------ | ------------------------------------------------------------------------ |
| `tools`   | What scripts can call    | [Tools and the registry](/guide/tools), [MCP servers](/guide/mcp)        |
| `rules`   | What they may do         | [Policies and approvals](/guide/policies)                                |
| `show`    | What they can show       | [Showing results to the user](/guide/artifacts)                          |
| `sandbox` | Where they run           | [Sandbox and limits](/guide/sandbox)                                     |
| `check`   | How they are checked     | [Sandbox and limits](/guide/sandbox#typescript-or-javascript)            |
| `prompt`  | What the model reads     | [Search mode](/guide/search-mode)                                        |
| `store`   | Where shared state lives | [Limits](/guide/policies#limits), [approvals](/guide/policies#approvals) |
| `watch`   | Who watches              | [Events and the journal](/guide/events)                                  |

What is true of one tool is said on that tool, not here: its effect, whether the
model may also [call it directly](/guide/direct-tools), and
[what the model already knows about it](/guide/tools#a-smaller-prompt).

### Each part by hand

`codeTool` is a short form of `codeMode`, which takes each part from you. Use
it when you install `@forceps/lockgate-core` without the main package, or keep
one registry for several code tools:

```ts
import { codeMode, createRegistry, defaultRules } from "@forceps/lockgate";
import { quickjs } from "@forceps/lockgate/quickjs";

const registry = await createRegistry([listCustomers, listInvoices]);

const code = codeMode({ registry, rules: defaultRules(), sandbox: { executor: quickjs() } });
```

You can look at what the model will see:

```ts
code.description; // the tool's prompt
code.typings; // the generated .d.ts
```

## 3. Give it to the model

```ts
import { generateText, stepCountIs } from "ai";
import { terminalApprove } from "@forceps/lockgate";
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";

const result = await generateText({
  model,
  prompt: "Which enterprise customers have overdue invoices?",
  tools: aiSdkTools(code, { approve: terminalApprove() }),
  stopWhen: stepCountIs(10),
});
```

`aiSdkTools` returns the code tool under its name, `code`. `approve` answers
when a rule asks a person, as it does before a write. `terminalApprove()`
asks you at the terminal, which is enough for development; a deployed
application [asks its own user](/guide/policies#approvals). Without `approve`,
every such call is denied.

The model writes one script that lists the customers, loops over their
invoices and returns the names. `consoleReporter` prints each step:

```text
[lockgate 3f9c1a7e] run started on quickjs (isolation: wasm)
[lockgate 3f9c1a7e]   call crm.listCustomers({"tier":"enterprise"})
[lockgate 3f9c1a7e]     policy: allow [allow-read]
[lockgate 3f9c1a7e]   done crm.listCustomers in 12 ms: [{"id":"acme",...}]
...
[lockgate 3f9c1a7e] run completed: ["Acme"]
```

## Without a framework

`code.execute` runs a script directly. Use it in tests or your own loop:

```ts
const result = await code.execute(
  { code: `return (await codemode.crm.listCustomers({ tier: "all" })).length;` },
  { context: { userId: session.userId } },
);

switch (result.status) {
  case "completed":
    result.value; // the script's return value
    break;
  case "failed":
    result.error; // what failed and where, ready for the model
    break;
  case "suspended":
    result.pending; // a tool call that waits for a human
    break;
}
```

`context` reaches your tools and rules. It never enters the sandbox or
the journal.

## Start from files that run

`lockgate init` writes this page as two files: the tools, and an agent for your
framework that gives them to a model.

```sh
npx lockgate init --adapter ai-sdk
```

The adapters are `ai-sdk`, `anthropic`, `openai`, `openai-agents`, `langchain`
and `mcp-server`. It prints what to install and run, and never overwrites a
file. See [the CLI](/packages/cli).

## When you are done

A tool source can hold a connection open, as an [MCP server](/guide/mcp) does.
`code.close()` closes every source the code tool loaded, so the process can
exit:

```ts
await code.close();
```

## Next steps

- [Tools and the registry](/guide/tools): effects, examples, host context.
- [Policies and approvals](/guide/policies): pause a run for a human.
- [MCP servers as tools](/guide/mcp): load the tools of any MCP server.
- [Search mode](/guide/search-mode) and [direct tools](/guide/direct-tools): for
  large APIs and single calls.
- [Runnable examples](/examples/): one per adapter, on the same billing API.
