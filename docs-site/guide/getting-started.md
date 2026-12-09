# Quick start

This page builds a working code tool in three steps and hands it to a model with
the Vercel AI SDK. Every other framework works the same way; only the last step
changes. See [Agent frameworks](/guide/adapters).

```sh
npm install @forceps/lockgate ai zod
```

## 1. Define your tools

A tool has a dotted name, a description, an effect and an input schema. The
effect tells the policy what the tool can do: `read`, `write` or `destructive`.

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
  onEvent: consoleReporter(), // prints every step of a run, live
});
```

- `tools` takes tools from code and tool sources, such as an [MCP server](/guide/mcp).
- `onEvent` receives every event of a run. See [Events and the journal](/guide/events).

`codeTool` fills in the rest of the common setup:

- **The sandbox** is QuickJS. See [Sandbox and limits](/guide/sandbox).
- **The policy** is the default one: reads run, writes ask a person, destructive
  tools are refused. See [Policies and approvals](/guide/policies).
- **The model writes TypeScript**, and it is type-checked against your tools
  before it runs.

Pass `executor` or `policy` to replace a default. Every other option of
`codeMode` works here too.

### Each part by hand

`codeTool` is a short form of `codeMode`, which takes each part from you. The
other guides use this form, because it shows where each part goes:

```ts
import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate";
import { quickjs } from "@forceps/lockgate/quickjs";

const registry = await createRegistry([listCustomers, listInvoices]);

const code = codeMode({ registry, executor: quickjs(), policy: defaultPolicy() });
```

You can look at what the model will see:

```ts
code.description; // the tool's prompt
code.typings; // the generated .d.ts
```

## 3. Give it to the model

```ts
import { generateText, stepCountIs } from "ai";
import { aiSdkTool } from "@forceps/lockgate/ai-sdk";

const result = await generateText({
  model,
  prompt: "Which enterprise customers have overdue invoices?",
  tools: { code: aiSdkTool(code) },
  stopWhen: stepCountIs(10),
});
```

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

`context` reaches your tools and policy rules. It never enters the sandbox or
the journal.

## Next steps

- [Tools and the registry](/guide/tools): effects, examples, host context.
- [Policies and approvals](/guide/policies): pause a run for a human.
- [MCP servers as tools](/guide/mcp): load the tools of any MCP server.
- [Search mode](/guide/search-mode) and [direct tools](/guide/direct-tools): for
  large APIs and single calls.
- [Runnable examples](/examples/): one per adapter, on the same billing API.
