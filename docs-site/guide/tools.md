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

| Field             | Purpose                                                                              |
| ----------------- | ------------------------------------------------------------------------------------ |
| `name`            | Dotted path the script calls: `codemode.orders.refund(...)`.                         |
| `description`     | Shown to the model as a doc comment on the function.                                 |
| `effects`         | `read`, `write` or `destructive`. The rules decide by it.                            |
| `input`           | Any [Standard Schema](https://standardschema.dev). Validated before `invoke`.        |
| `output`          | Optional. Gives the model a typed return value instead of `any`.                     |
| `examples`        | Optional. Shown to the model with the function.                                      |
| `labels`          | Optional. What the output is, for [data-flow rules][labels].                         |
| `invoke`          | Runs in your process, never in the sandbox.                                          |
| `simulate`        | Optional. What `invoke` would return, for a [dry run][plan].                         |
| `direct`          | Optional. `true` lets the model also [call the tool directly][direct].               |
| `forModel`        | Optional. What the model reads when it [calls the tool directly][large].             |
| `alsoKnownAs`     | Optional. The name of a tool the model [already has][smaller], with this input.      |
| `nullMeansUnused` | Optional. Lets a script [leave out][smaller] required properties that may be `null`. |

[direct]: /guide/direct-tools
[large]: /guide/direct-tools#a-large-result
[smaller]: #a-smaller-prompt
[labels]: /guide/policies#rules-on-where-data-goes
[plan]: /guide/policies#dry-runs-and-approved-plans

Every dot-separated part of a name must be a JavaScript identifier. Two tools
cannot share a name, and a tool cannot have the name of a namespace.

### A schema library that cannot produce JSON Schema

lockgate generates the model's types from JSON Schema. Zod 4, Valibot and
ArkType produce it. Zod 3 validates but does not, so `defineTool` refuses its
schema with an error that names the way out: give the JSON Schema next to it.

```ts
import { defineTool, withJsonSchema } from "@forceps/lockgate";
import { z } from "zod"; // zod 3
import { zodToJsonSchema } from "zod-to-json-schema";

const input = z.object({ imo: z.string() });

const getVessel = defineTool({
  name: "fleet.getVessel",
  description: "Get a vessel by its IMO number.",
  effects: "read",
  input: withJsonSchema(input, zodToJsonSchema(input)),
  invoke: ({ imo }) => fleet.get(imo),
});
```

The schema still validates and still types `invoke`. Tools you already have as
AI SDK tools need none of this: [`fromAiSdkTools`](#tools-you-already-have)
reads Zod 3 and Zod 4 schemas the way the AI SDK does.

## Effects

The effect is the most important field: it is what the
[default rules](/guide/policies#the-default-rules) decide by.

- **`read`** changes nothing. It runs without asking.
- **`write`** changes something that can be changed back. A human is asked first.
- **`destructive`** cannot be undone. It is refused unless you allow it.

Declare the effect honestly. A wrong effect is a wrong decision.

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
and on the code tool, `codeTool<Session>(...)`, so rules and `execute` see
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
      reads: ["getVessel", "listVessels"],
      destructive: ["deleteVessel"],
    }),
  ],
});
```

Each tool keeps its description, its schemas and its function. A script calls
it as `codemode.app.getVessel(...)`. A name that is not a JavaScript identifier
is changed to one: `get-vessel` becomes `getVessel`.

| Option            | Purpose                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `namespace`       | Required. The namespace scripts call the tools under.                                        |
| `reads`           | The tools that only read, by the name each has in the framework.                             |
| `destructive`     | The tools whose change cannot be undone, by the same name.                                   |
| `direct`          | The tools the model may also [call directly](/guide/direct-tools): `true` for all, or names. |
| `alsoKnownAs`     | For a tool the model [already has](#a-smaller-prompt): that tool's name, by the name here.   |
| `nullMeansUnused` | `true` lets a script [leave out](#a-smaller-prompt) required properties that may be `null`.  |
| `labels`          | Labels for the output of these tools, for [data-flow rules](/guide/policies).                |
| `onWarning`       | Receives what you should fix after the tools load. Defaults to `console.warn`.               |

Four things to know:

- **A tool counts as `write` until you say otherwise.** The framework does not
  say what a tool can do, so lockgate assumes it changes something, and the
  default rules ask a person before each call. Name the tools that only read
  in `reads`, and the ones whose change cannot be undone in `destructive`. A
  warning lists the ones you have not named, and another the names that match
  no tool.
- **Give the model the code tool in place of these tools.** A tool the model
  can still call on its own passes no rule and is not in the journal. For
  tools the model should call without a script, use
  [direct tools](/guide/direct-tools).
- **The framework's own approval is not read.** `needsApproval` on an AI SDK or
  Agents SDK tool has no effect here. The rules decide about every call.
- **Some tools are left out**, with a warning: a tool without a function to
  run, and a tool that the model's provider runs, such as web search.

### Tools that close over the request

Many applications build their tools per request, around the session or the
tenant: `toolsFor(session)`. Give `fromAiSdkTools` that function, and build the
code tool once per process:

```ts
const code = await codeTool<Session>({
  tools: [
    fromAiSdkTools((session: Session) => toolsFor(session), {
      namespace: "app",
      reads: ["getVessel"],
    }),
  ],
});

// per request
aiSdkTools(code, { context: () => session });
```

The function runs once when the tools load, to read their names and schemas.
There is no request then, so the context it gets throws when it is read: build
the tools without touching it, and read it inside `execute`. After that the
function runs once per run with that run's host context, and the tool it builds
is the one that executes.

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
the code tool. To write your own prompt, pass `prompt: { describe }` to `codeTool`.

### A smaller prompt

The types are sent on every turn. Three things keep them short:

- **Shapes that repeat are declared once.** An object type that two or more
  tools share becomes `type Vessel = { ... }` above the API, and the tools refer
  to it by name. The name comes from the schema's `title`, its key in `$defs`,
  or the property it sits under. This needs no option.
- **`alsoKnownAs`** is for a tool the model also has on its own, outside
  lockgate, with the same input. The prompt then points at that definition
  and does not repeat the description and the input type. It is a fact of the
  tool, so it goes on the tool, or on the source by the tool's name there:

  ```ts
  defineTool({ name: "app.searchPositions", alsoKnownAs: "search_positions", ... });

  fromAiSdkTools(tools, { namespace: "app", alsoKnownAs: { searchPositions: "search_positions" } });
  ```

  A [direct tool](/guide/direct-tools) is pointed at without this.
- **`nullMeansUnused: true`** is for schemas written for strict providers,
  where every property is required and `null` means "not used". A script then
  names only the properties it uses, and the tool receives `null` for the
  rest. The rules and the journal see the input with the nulls filled in. Set
  it on a tool, or on a framework source for every tool of it:

  ```ts
  defineTool({ name: "app.searchPositions", nullMeansUnused: true, ... });

  fromAiSdkTools(tools, { namespace: "app", nullMeansUnused: true });
  ```
