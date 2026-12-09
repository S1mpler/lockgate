# @forceps/lockgate-adapter-langchain

The lockgate code tool for [LangChain.js](https://github.com/langchain-ai/langchainjs)
and LangGraph.

```ts
import { langchainTools } from "@forceps/lockgate-adapter-langchain";
import { createAgent } from "langchain";

const agent = createAgent({
  model,
  tools: langchainTools(code),
});

const result = await agent.invoke({
  messages: [{ role: "user", content: "Which customers have overdue invoices?" }],
});
```

`code` is what `codeMode()` returns. `langchainTools` returns the code tool in an
array. With [`direct`](https://s1mpler.github.io/lockgate/docs/guide/direct-tools), the tools the model may call directly come with it. The tool is a LangChain structured tool, so
it also works in a LangGraph `ToolNode`, with `model.bindTools`, and in a loop
of your own. The package needs `@langchain/core` version 1.

## What the model receives

- **A completed run:** the script's value as JSON text.
- **A failed run:** text that starts with `Error:`, with the message, the line and
  the code around it. When the tool was called with a tool call, the tool
  message also has `status: "error"`. This covers type errors, runtime errors,
  denied calls and limits.

The tool does not throw for a failed run. What LangChain does with a thrown
error depends on how the tool is called: an agent may turn it into a message, a
loop of your own stops. The same message in every case is easier to rely on.

## Host context

The `context` of the run is the host context of every script. It reaches your
tools and rules, never the sandbox:

```ts
await agent.invoke(input, { context: { userId: session.userId } });
```

To send something else, derive it from the run's config:

```ts
langchainTools(code, {
  context: (config) => ({ threadId: config.configurable?.thread_id }),
});
```

## Approvals and run logs

```ts
langchainTools(code, {
  approve: async (pending) =>
    (await askTheUser(pending)) ? { kind: "allow" } : { kind: "deny", reason: "The user said no." },
  onRun: (run) => auditLog.write(run.journal),
});
```

- `approve` answers a tool call that a lockgate rule sent to a human. The run
  waits for the answer. Without it, every such call is denied.
- `onRun` receives every finished run with its journal.

This does not use LangGraph's `interrupt` or the human-in-the-loop middleware.
Those stop before a tool runs. lockgate asks in the middle of a script, about
one call inside it. Approval in a later request is not built for this adapter
yet.

## The tools you already have

`fromLangChainTools` turns the tools of your application into lockgate tools,
so scripts can call them:

```ts
import { createRegistry } from "@forceps/lockgate-core";
import { fromLangChainTools } from "@forceps/lockgate-adapter-langchain";

const registry = await createRegistry([
  fromLangChainTools(tools, { namespace: "app", reads: ["get_vessel"] }),
]);
```

- A tool counts as `write` until `reads` or `destructive` names it, by the
  tool's `name`. A warning lists the tools you have not named.
- `direct: true`, or a list of names, lets the model also call those tools
  directly.
- The tool is invoked with the run's abort signal and the host context as
  `context`. LangChain validates the input against the tool's schema.
- LangChain tools declare no output, so a script reads their result as `any`.

Give the model the code tool in place of these tools. A tool the model calls on
its own passes no rule.
