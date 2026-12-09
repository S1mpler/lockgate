# Quick start

This page builds a working code tool in four steps and hands it to a model with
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

## 2. Create the registry

The registry collects tools from code and from [MCP servers](/guide/mcp), and
generates the TypeScript API the model sees.

```ts
import { createRegistry } from "@forceps/lockgate";

const registry = await createRegistry([listCustomers, listInvoices]);
```

## 3. Create the code tool

```ts
import { codeMode, consoleReporter, defaultPolicy } from "@forceps/lockgate";
import { quickjs } from "@forceps/lockgate/quickjs";

const code = codeMode({
  registry,
  executor: quickjs(),
  policy: defaultPolicy(),
  onEvent: consoleReporter(), // prints every step of a run, live
});
```

- `executor` is the sandbox that runs the model's script. See [Sandbox and limits](/guide/sandbox).
- `policy` decides about every tool call. The default allows reads, asks before
  writes and refuses destructive tools. See [Policies and approvals](/guide/policies).
- `onEvent` receives every event of a run. See [Events and the journal](/guide/events).

You can look at what the model will see:

```ts
code.description; // the tool's prompt
code.typings; // the generated .d.ts
```

## 4. Give it to the model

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
