# @forceps/lockgate-core

Tool descriptors, the registry, `.d.ts` generation, policies, the event journal
and the `code` tool. No runtime dependencies. Runs on Node, Bun, Deno and Workers.

Core defines the `Executor` interface but ships no sandbox. Use it with an
executor package.

```ts
import {
  codeMode,
  consoleReporter,
  createRegistry,
  defaultPolicy,
  defineTool,
} from "@forceps/lockgate-core";

const listInvoices = defineTool({
  name: "billing.listInvoices",
  description: "List a customer's invoices.",
  effects: "read",
  input: z.object({ customerId: z.string() }), // any Standard Schema
  invoke: ({ customerId }) => db.invoice.findMany({ where: { customerId } }),
});

const code = codeMode({
  registry: await createRegistry([listInvoices]),
  executor, // from an executor package
  policy: defaultPolicy(),
  onEvent: consoleReporter(),
});

code.typings; // the .d.ts the model sees
code.description; // the prompt the model sees

const result = await code.execute(
  { code: `return (await codemode.billing.listInvoices({ customerId: "acme" })).length;` },
  { context: session },
);

if (result.status === "suspended") {
  // store result.journal, ask a human about result.pending, then:
  await code.resume(result.journal, { kind: "allow" }, { context: session });
}
```

See the [architecture](../../docs/architecture.md) for how the parts fit together.

## Large APIs

`codeMode({ api: "search" })` keeps the prompt small when the API is large. The
prompt shows the namespaces and their number of tools, and one function:

```ts
codemode.searchTools({ query: "invoices reminder" }); // the .d.ts of the tools that match
```

The model runs a script that returns what it finds, reads the declarations, and
then writes the script that calls the tools. The search is a tool call like any
other: the policy decides it, as a read, and the journal records it. The type
check still sees every tool, so a wrong call gets a precise error.

## Watching a run

`consoleReporter()` prints every step of a run as it happens. Pass it as
`onEvent` during development:

```text
[lockgate 3f9c1a7e] run started on quickjs (isolation: wasm)
[lockgate 3f9c1a7e]   call crm.listCustomers({"tier":"all"})
[lockgate 3f9c1a7e]     policy: allow [allow-read]
[lockgate 3f9c1a7e]   done crm.listCustomers in 12 ms: ["acme","globex"]
[lockgate 3f9c1a7e] run completed: 2
```

It prints tool inputs and outputs, shortened to 120 characters. Do not use it
where logs must stay free of user data. `consoleReporter({ write })` sends the
lines somewhere else.
