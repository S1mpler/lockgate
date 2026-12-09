# @forceps/lockgate-adapter-openai-agents

The lockgate code tool for the [OpenAI Agents SDK](https://github.com/openai/openai-agents-js).

```ts
import { openaiAgentsTools } from "@forceps/lockgate-adapter-openai-agents";
import { Agent, run } from "@openai/agents";

const agent = new Agent({
  name: "Billing",
  instructions: "Answer questions about invoices.",
  tools: openaiAgentsTools(code),
});

const result = await run(agent, "Which customers have overdue invoices?");
```

`code` is what `codeMode()` returns. `openaiAgentsTools` returns the code tool in
an array. With [`direct`](https://s1mpler.github.io/lockgate/docs/guide/direct-tools), the tools the model may call directly come with it. The package needs `@openai/agents` from
version 0.23.

## What the model receives

- **A completed run:** the script's value as JSON text.
- **A failed run:** text that starts with `Error:`, with the message, the line and
  the code around it. This covers type errors, runtime errors, denied calls and
  limits.

The tool does not throw for a failed run. The SDK replaces a thrown error with a
fixed sentence, and the model could not fix its script from that.

## Host context

The `context` you give to `run` is the host context of every script the agent
writes. It reaches your tools and rules, never the sandbox:

```ts
await run(agent, question, { context: { userId: session.userId } });
```

To send something else, derive it from the run context:

```ts
openaiAgentsTools(code, {
  context: (runContext) => ({ tenantId: runContext?.context.tenantId }),
});
```

## Approvals and run logs

```ts
openaiAgentsTools(code, {
  approve: async (pending) =>
    (await askTheUser(pending)) ? { kind: "allow" } : { kind: "deny", reason: "The user said no." },
  onRun: (run) => auditLog.write(run.journal),
});
```

- `approve` answers a tool call that a lockgate rule sent to a human. The run
  waits for the answer. Without it, every such call is denied.
- `onRun` receives every finished run with its journal.

This does not use the SDK's own `needsApproval`. That asks before a tool runs,
and stops the agent run to do so. lockgate asks in the middle of a script, about
one call inside it. Approval in a later request is not built for this adapter
yet.

## Strict mode and tracing

The tool is a strict function tool. lockgate's input schema has one required
string, `code`, and fits strict mode unchanged.

The SDK traces tool calls unless you turn tracing off. A trace holds the script
and its result. lockgate's journal is separate and stays in your process.

## The tools you already have

`fromOpenAIAgentsTools` turns the function tools of your application into
lockgate tools, so scripts can call them:

```ts
import { createRegistry } from "@forceps/lockgate-core";
import { fromOpenAIAgentsTools } from "@forceps/lockgate-adapter-openai-agents";

const registry = await createRegistry([
  fromOpenAIAgentsTools(tools, { namespace: "app", reads: ["get_vessel"] }),
]);
```

- A tool counts as `write` until `reads` or `destructive` names it, by the
  tool's `name` as the SDK holds it. A warning lists the tools you have not
  named.
- `direct: true`, or a list of names, lets the model also call those tools
  directly.
- The tool is invoked with a `RunContext` that holds the host context, and the
  run's abort signal.
- Hosted, computer, shell and patch tools are left out, with a warning.
- `needsApproval` is not read. lockgate's rules decide about every call.
- The SDK turns an error a tool throws into text for the model, so a script
  receives that text as the tool's result. Make the tool with
  `errorFunction: null` to fail the call instead.

Give the agent the code tool in place of these tools. A tool the model calls on
its own passes no rule.
