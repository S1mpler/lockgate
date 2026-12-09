# @forceps/lockgate-adapter-openai-agents

The lockgate code tool for the [OpenAI Agents SDK](https://github.com/openai/openai-agents-js).

```ts
import { openaiAgentsTool } from "@forceps/lockgate-adapter-openai-agents";
import { Agent, run } from "@openai/agents";

const agent = new Agent({
  name: "Billing",
  instructions: "Answer questions about invoices.",
  tools: [openaiAgentsTool(code)],
});

const result = await run(agent, "Which customers have overdue invoices?");
```

`code` is what `codeMode()` returns. The package needs `@openai/agents` from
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
writes. It reaches your tools and policy rules, never the sandbox:

```ts
await run(agent, question, { context: { userId: session.userId } });
```

To send something else, derive it from the run context:

```ts
openaiAgentsTool(code, {
  context: (runContext) => ({ tenantId: runContext?.context.tenantId }),
});
```

## Approvals and run logs

```ts
openaiAgentsTool(code, {
  approve: async (pending) =>
    (await askTheUser(pending)) ? { kind: "allow" } : { kind: "deny", reason: "The user said no." },
  onRun: (run) => auditLog.write(run.journal),
});
```

- `approve` answers a tool call that lockgate's policy sent to a human. The run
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
