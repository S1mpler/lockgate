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
and on the code tool, `codeTool<Session>(...)`, so policy rules and `execute` see
the same type.

`defineTool` keeps the types of its schemas, so a test can call the tool
directly with type checking. The input is still validated when it runs:

```ts
await refundOrder.invoke({ id: "42" }, ctx); // input and result are typed
```

`context` is how you scope a tool to the person who asked. It never enters the
sandbox or the journal, so a script cannot read or forge it. Each adapter has a
`context` option to fill it; see [Agent frameworks](/guide/adapters).

## Tools you already have

An agent that exists already has tools in the format of its framework. Three
adapters turn them into lockgate tools, so you do not write them twice:

```ts
import { fromAiSdkTools } from "@forceps/lockgate/ai-sdk";
import { fromLangChainTools } from "@forceps/lockgate/langchain";
import { fromOpenAIAgentsTools } from "@forceps/lockgate/openai-agents";

const code = await codeTool({
  tools: [
    fromAiSdkTools(tools, {
      namespace: "app",
      effects: { getVessel: "read", listVessels: "read" },
    }),
  ],
});
```

Each tool keeps its description, its schemas and its function. A script calls
it as `codemode.app.getVessel(...)`. A name that is not a JavaScript identifier
is changed to one: `get-vessel` becomes `getVessel`.

| Option      | Purpose                                                                        |
| ----------- | ------------------------------------------------------------------------------ |
| `namespace` | Required. The namespace scripts call the tools under.                          |
| `effects`   | The effect of each tool, by the name it has in the framework.                  |
| `labels`    | Labels for the output of these tools, for [data-flow rules](/guide/policies).  |
| `onWarning` | Receives what you should fix after the tools load. Defaults to `console.warn`. |

Four things to know:

- **A tool counts as `write` until you say otherwise.** The framework does not
  say what a tool can do, so lockgate assumes it changes something, and the
  default policy asks a person before each call. Name the tools that only read
  in `effects`. A warning lists the ones you have not named.
- **Give the model the code tool in place of these tools.** A tool the model
  can still call on its own passes no policy and is not in the journal. For
  tools the model should call without a script, use
  [direct tools](/guide/direct-tools).
- **The framework's own approval is not read.** `needsApproval` on an AI SDK or
  Agents SDK tool has no effect here. The policy decides about every call.
- **Some tools are left out**, with a warning: a tool without a function to
  run, and a tool that the model's provider runs, such as web search.

The function gets what lockgate has for a call: the run's abort signal and the
[host context](#host-context). An AI SDK tool receives the host context as
`context` and an empty `messages`, because a script calls it, not a model turn.

The Anthropic and OpenAI SDKs describe tools but do not hold a function to run,
so there is nothing to convert. Write those tools with `defineTool`.

## The registry

`codeTool` puts its `tools` into a registry for you. Make one yourself when you
give it to `codeMode`, or want to add tools later:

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
the code tool. To write your own prompt, pass `describe` to `codeTool`.
