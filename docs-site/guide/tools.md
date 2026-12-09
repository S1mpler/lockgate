# Tools and the registry

A script can only do what your tools let it. This page shows how to describe a
tool, how tools are grouped, and what the model sees.

## Defining a tool

```ts
import { defineTool } from "@forceps/lockgate";
import { z } from "zod";

const refundOrder = defineTool({
  name: "orders.refund",
  description: "Refund an order in full.",
  effects: "write",
  input: z.object({ id: z.string(), reason: z.string().optional() }),
  output: z.object({ refundId: z.string(), amount: z.number() }),
  examples: [{ input: { id: "42" }, output: { refundId: "r_9", amount: 120 } }],
  invoke: ({ id, reason }) => payments.refund(id, { reason }),
});
```

| Field         | Purpose                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `name`        | Dotted path the script calls: `codemode.orders.refund(...)`.                  |
| `description` | Shown to the model as a doc comment on the function.                          |
| `effects`     | `read`, `write` or `destructive`. The policy decides by it.                   |
| `input`       | Any [Standard Schema](https://standardschema.dev). Validated before `invoke`. |
| `output`      | Optional. Gives the model a typed return value instead of `any`.              |
| `examples`    | Optional. Shown to the model with the function.                               |
| `invoke`      | Runs in your process, never in the sandbox.                                   |

Every dot-separated part of a name must be a JavaScript identifier. Two tools
cannot share a name, and a tool cannot have the name of a namespace.

## Effects

The effect is the most important field: it is what the
[default policy](/guide/policies#the-default-policy) decides by.

- **`read`** changes nothing. It runs without asking.
- **`write`** changes something that can be changed back. A human is asked first.
- **`destructive`** cannot be undone. It is refused unless you allow it.

Declare the effect honestly. A wrong effect is a wrong policy decision.

## Host context

The second argument of `invoke` is the call context:

```ts
invoke: (input, ctx) => {
  ctx.context; // what the host passed to execute: user, tenant, session
  ctx.signal; // aborted when the run stops
  ctx.runId;
  ctx.callId;
};
```

Type it on the context parameter, `invoke: (input, ctx: CallContext<Session>) => ...`,
and on the code tool, `codeMode<Session>(...)`, so policy rules and `execute` see
the same type.

`defineTool` keeps the types of its schemas, so a test can call the tool
directly with type checking. The input is still validated when it runs:

```ts
await refundOrder.invoke({ id: "42" }, ctx); // input and result are typed
```

`context` is how you scope a tool to the person who asked. It never enters the
sandbox or the journal, so a script cannot read or forge it. Each adapter has a
`context` option to fill it; see [Agent frameworks](/guide/adapters).

## The registry

```ts
import { createRegistry } from "@forceps/lockgate";
import { mcp } from "@forceps/lockgate/mcp";

const registry = await createRegistry([refundOrder, mcp("https://crm.example.com/mcp")]);

await registry.add(anotherTool); // later
registry.list(); // every tool
registry.get("orders.refund");
registry.search("refund order"); // best match first
```

A registry takes tools defined in code and tool sources, such as an
[MCP server](/guide/mcp). A source is anything with a `name` and a `load()`
that returns tool descriptors, so you can write your own.

## What the model sees

The registry generates a `.d.ts` file from all tools. For the tool above, the
model reads roughly:

```ts
declare const codemode: {
  orders: {
    /**
     * Refund an order in full.
     * @example {"id":"42"} → {"refundId":"r_9","amount":120}
     */
    refund(input: { id: string; reason?: string }): Promise<{ refundId: string; amount: number }>;
  };
};
```

`code.typings` holds the exact text, and `code.description` the full prompt of
the code tool. To write your own prompt, pass `describe` to `codeMode`.
