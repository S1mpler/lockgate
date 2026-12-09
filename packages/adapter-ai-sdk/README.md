# @forceps/lockgate-adapter-ai-sdk

The lockgate code tool as a [Vercel AI SDK](https://ai-sdk.dev) tool.

```ts
import { generateText, stepCountIs } from "ai";
import { aiSdkTool } from "@forceps/lockgate-adapter-ai-sdk";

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

## Approval in a later request

`approve` answers while the tool call waits. In a web application the person
often answers in a later request. Use `aiSdkWaitingTool` for that:

```ts
const codeTool = aiSdkWaitingTool(code);

const result = await generateText({
  model,
  messages,
  tools: { code: codeTool.tool },
  stopWhen: [stepCountIs(10), codeTool.stopWhenWaiting],
});

const [waiting] = codeTool.waitingCalls(result.toolResults);
if (waiting) {
  await db.save({ waiting, messages: [...messages, ...result.response.messages] });
  return showToThePerson(waiting.pending); // the tool, its input, its effect
}
```

In the request that brings the answer:

```ts
const { waiting, messages } = await db.take(id);
const step = await codeTool.resume(waiting, { kind: "allow" }, messages);
if (step.status === "done") {
  await generateText({ model, messages: step.messages, tools, stopWhen });
}
```

`resume` puts the script's value into the messages, in place of the tool
result. It returns `waiting` again when the script reaches another call that
needs a person. Tool calls that already ran do not run again.

While a call waits, the model's messages hold only a short text. The stored run
is in `result.toolResults`, for your code.

Keep the waiting call on your server: whoever can change it can change what the
run does. Resuming the same copy twice is
refused. By default only within one process: with several, pass
`codeMode({ resumes })` backed by a shared store. `context` is built again at `resume`, so check
there that the person who answers may do so.

This does not use the AI SDK's own `toolApproval`. That asks before a tool
runs. lockgate asks in the middle of a script, about one call inside it.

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
