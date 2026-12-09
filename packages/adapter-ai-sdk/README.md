# @lockgate/adapter-ai-sdk

The lockgate code tool as a [Vercel AI SDK](https://ai-sdk.dev) tool.

```ts
import { generateText, stepCountIs } from "ai";
import { aiSdkTool } from "@lockgate/adapter-ai-sdk";

const result = await generateText({
  model,
  prompt: "Which customers have overdue invoices?",
  tools: { code: aiSdkTool(code) },
  stopWhen: stepCountIs(10),
});
```

`code` is what `codeMode()` returns. The tool works with `generateText`,
`streamText` and agents. It needs `ai` version 7.

## What the model receives

- **A completed run:** the value the script returned.
- **A failed run:** a tool error with the message, the line and the code around
  it. This covers type errors, runtime errors, denied tool calls and limits. The
  model can read it and write a fixed script in its next step.

## Approvals

When lockgate's policy answers `ask` for a tool call, the run pauses. Give the
adapter an `approve` function to answer:

```ts
aiSdkTool(code, {
  approve: async (pending) => {
    const yes = await askTheUser(`Run ${pending.tool}?`, pending.input);
    return yes ? { kind: "allow" } : { kind: "deny", reason: "The user said no." };
  },
});
```

The run continues from where it stopped. Tool calls that already ran do not run
again. Without `approve`, every such call is denied, and the script receives an
error it can handle.

`approve` must answer while the tool call waits. Stopping and resuming in a
later request is on the [roadmap](../../docs/roadmap.md#adapters).

## Host context

Pass the user or tenant of the request to your tools and policy rules. It never
enters the sandbox.

```ts
aiSdkTool(code, { context: () => ({ userId: session.userId }) });
```

## Run logs

`onRun` receives every finished run with its journal: the code, each tool call,
each policy decision and the result.

```ts
aiSdkTool(code, { onRun: (run) => auditLog.write(run.journal) });
```
