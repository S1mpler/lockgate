# @lockgate/core

Tool descriptors, the registry, `.d.ts` generation, policies, the event journal
and the `code` tool. No runtime dependencies. Runs on Node, Bun, Deno and Workers.

Core defines the `Executor` interface but ships no sandbox. Use it with an
executor package.

```ts
import { codeMode, createRegistry, defaultPolicy, defineTool } from "@lockgate/core";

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
  onEvent: (event) => console.log(event.type),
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
