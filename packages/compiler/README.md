# @forceps/lockgate-compiler

Lets the model write TypeScript. A script is checked against your tools' types
before it runs, so a wrong field name costs one cheap round trip and no sandbox
run.

```ts
import { codeMode } from "@forceps/lockgate-core";
import { typescript } from "@forceps/lockgate-compiler";

const code = codeMode({ registry, executor, policy, compiler: typescript() });
```

The `@forceps/lockgate` package does this for you.

## What the model gets back

For this script:

```ts
const invoices = await codemode.billing.listInvoices({ customerId: "acme" });
return invoices.map((invoice) => invoice.amont);
```

the run fails before the sandbox starts, with:

```text
The code did not compile:
line 2: Property 'amont' does not exist on type '{ amount: number; status: "open" | "paid"; }'. Did you mean 'amount'?
```

## What it checks

- The script against the generated tool types: tool names, inputs, outputs.
- Names the sandbox does not have. `fetch`, `setTimeout` and `process` are type
  errors. `console` is allowed.
- Syntax. Imports are rejected.

## What it does not support

Types are removed by replacing them with spaces, so every statement stays on its
line and runtime errors point at the right place. TypeScript syntax that is more
than a type cannot be removed this way and is rejected with advice:

- enums
- namespaces
- constructor parameter properties (`constructor(private x: number)`)
- angle-bracket assertions (`<T>value`)

## Options

- `typescript({ typeCheck: false })` only removes types. Use it when speed matters
  more than early errors.

## Cost

The first script takes about 120 ms, because TypeScript's library files load.
Later scripts take about 5 ms. The package depends on the TypeScript compiler,
which is large, and it needs Node.
