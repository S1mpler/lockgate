# @forceps/lockgate-core

Tool descriptors, the registry, `.d.ts` generation, rules, the event journal
and the `code` tool. No runtime dependencies. Runs on Node, Bun, Deno and Workers.

Core defines the `Executor` interface but ships no sandbox. Use it with an
executor package.

```ts
import {
  codeMode,
  consoleReporter,
  createRegistry,
  defaultRules,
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
  rules: defaultRules(),
  sandbox: { executor }, // from an executor package
  watch: consoleReporter(),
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

`codeMode({ prompt: { discovery: "search" } })` keeps the prompt small when the API is large. The
prompt shows the namespaces and their number of tools, and one function:

```ts
codemode.searchTools({ query: "invoices reminder" }); // the .d.ts of the tools that match
```

The model runs a script that returns what it finds, reads the declarations, and
then writes the script that calls the tools. The search is a tool call like any
other: the rules decide it, as a read, and the journal records it. The type
check still sees every tool, so a wrong call gets a precise error.

## Direct tools

`direct: true` on a tool lets the model call it directly, next to the code
tool. It is a fact of the tool, so `codeMode` has no option for it. A source
takes `direct: true` for all its tools, or a list of names.

```ts
const listInvoices = defineTool({ name: "billing.listInvoices", direct: true, ... });

const code = codeMode({ registry: await createRegistry([listInvoices]), rules, sandbox });

code.direct; // billing_listInvoices
await code.direct[0].run({ customerId: "acme" }); // a run with one tool call
```

The model makes one call directly and writes code for several calls or for part
of a large result. A direct call passes the same rules, is recorded in the same
journal, and can wait for a person: `code.resume` continues it. No code runs, so
no sandbox starts. A result too large to return tells the model to use the code
tool. The prompt does not describe a direct tool twice: the `.d.ts` keeps its
result type and refers to the tool for the input.

A tool's `forModel(output, input)` is what the model reads of a direct call; the
run's `value` stays whole and `modelValueOf(run)` gives the one to send.
`sandbox.maxDirectOutput` limits what the model reads of a direct call.

## The options of `codeMode`

| Option     | What it is                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `registry` | What a script can call.                                                                                                                   |
| `rules`    | What a script may do: `allow`, `ask`, `deny`, `defaultRules()` and `limit`.                                                               |
| `sandbox`  | Where scripts run, `executor`, and the limits of every run, such as `timeout: "20s"` and `memory: "64mb"`.                                |
| `compiler` | The language of the script. Defaults to `plainJavaScript()`.                                                                              |
| `show`     | Gives a script `codemode.show.<name>(value)`: the host reads what a run showed from `artifacts` of its result, and the model gets a note. |
| `prompt`   | What the model reads: `discovery: "search"`, and `describe` for a prompt of your own.                                                     |
| `store`    | Where shared state lives: `limits` for the counts of `limit`, `resumes` for the pauses already resumed.                                   |
| `watch`    | Receives every event of every run: one listener, or a list.                                                                               |

What is true of one tool is on the tool:

- `direct` lets the model also call it directly.
- `alsoKnownAs` names a tool the model already has outside lockgate with the
  same input, so the prompt does not repeat it.
- `nullMeansUnused` lets a script leave out a required property that may be
  `null`.

Also in this package:

- `withJsonSchema(schema, jsonSchema)` is for a schema library that validates
  but cannot produce JSON Schema, such as Zod 3.
- `toolsCalledIn(journal)` names the tools a run called.

Object types that repeat in the generated `.d.ts` are declared once and
referred to by name.

Adapters give a framework the code tool and the direct tools at once: `aiSdkTools(code)`,
`anthropicTools(code)`, `openaiTools(code)`, `openaiAgentsTools(code)`,
`langchainTools(code)`. `mcpServer(code)` lists them without a change.

## Watching a run

`consoleReporter()` prints every step of a run as it happens. Pass it in
`watch` during development:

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
