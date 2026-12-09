# What is lockgate?

lockgate replaces many separate tool calls with one `code` tool. The model writes
TypeScript against a typed API generated from your tools, a sandbox runs it, and
every tool call goes back through a policy before your host runs the real tool.
Only the script's final result enters the model's context.

It is a component, not a harness. Your agent loop, prompts, memory and UI stay
the same. lockgate works on plain Node with any model and any sandbox.

::: warning Status: early
Version 0.1 is on npm. The API can still change before 1.0. See the
[roadmap](/project/roadmap).
:::

## The problem

Every tool you give a model costs context. Its name, description and JSON schema
are in the prompt on every turn, and every result comes back through the model.
A task that needs twenty calls costs twenty round trips, and every intermediate
result fills the context window, even the parts the model never needed.

## How Code Mode works

Instead of calling tools one by one, the model writes a short script:

```ts
const customers = await codemode.crm.listCustomers({ tier: "enterprise" });
const overdue = [];
for (const customer of customers) {
  const invoices = await codemode.billing.listInvoices({ customerId: customer.id });
  if (invoices.some((invoice) => invoice.status === "overdue")) overdue.push(customer.name);
}
return overdue;
```

lockgate runs it in five steps:

1. **Compile.** The script is type-checked against your tools' types. A wrong
   field name fails here, before anything runs.
2. **Execute.** A sandbox runs the script. It has no network, no file system and
   no host objects.
3. **Bridge.** Each `codemode.*` call leaves the sandbox as a message.
4. **Policy.** Your policy allows, denies or asks a human about the call.
5. **Invoke.** Your host runs the real tool and sends the result back in.

The model receives one value: the list of names.

## When it helps

For tasks that need many calls or much data, lockgate needs 93% to 96% fewer
input tokens and two model turns instead of three or four in
[the benchmarks](/project/benchmarks). A single lookup costs a little more,
because the code tool's prompt is larger than one tool definition.

Options for the rest:

- **[Search mode](/guide/search-mode)** keeps the prompt small when you have
  hundreds of tools.
- **[Direct tools](/guide/direct-tools)** let the model make a single call
  without writing a script.
- **[Dry runs](/guide/policies#dry-runs-and-approved-plans)** show a person
  every change a script would make, so they approve the plan once.
- **[Serve your API](/guide/serve-your-api)** turns an OpenAPI document into
  tools and serves the code tool over MCP with OAuth.

## What it is not

- **Not an agent framework.** It plugs into the one you use, through an
  [adapter](/guide/adapters).
- **Not a sandbox only.** The sandbox contains the script. What an allowed tool
  does is decided by your [policy](/guide/policies).
- **Not tied to one model.** Any model that can write JavaScript can use it.

## Next steps

- [Install](/guide/installation) the packages.
- Follow the [quick start](/guide/getting-started).
- Read the [proposal](/project/proposal) for the full design and its risks.
