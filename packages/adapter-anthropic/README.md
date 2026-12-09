# @forceps/lockgate-adapter-anthropic

The lockgate code tool for the [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript).

```ts
import { anthropicTools } from "@forceps/lockgate-adapter-anthropic";

const tools = anthropicTools(code);
```

`code` is what `codeMode()` returns. `tools` gives you the code tool in two
forms. With [`direct`](https://s1mpler.github.io/lockgate/docs/guide/direct-tools), the tools the model may call directly come with it. The package needs `@anthropic-ai/sdk` version 1.

## With the SDK's tool runner

The runner calls the model, runs the tool and repeats until the model is done.

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const message = await client.beta.messages.toolRunner({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  tools: tools.runnables,
  messages: [{ role: "user", content: "Which customers have overdue invoices?" }],
});
```

## With a loop of your own

```ts
const response = await client.messages.create({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  tools: tools.definitions,
  messages,
});

const toolUses = response.content.filter((block) => block.type === "tool_use");
const results = await Promise.all(toolUses.map((toolUse) => tools.handle(toolUse)));

messages.push({ role: "assistant", content: response.content });
messages.push({ role: "user", content: results });
```

`handle` returns the `tool_result` block for one `tool_use` block. It does not
throw when a script fails.

## What the model receives

- **A completed run:** the script's value as JSON text.
- **A failed run:** a result with `is_error: true`, the message, the line and the
  code around it. This covers type errors, runtime errors, denied calls and
  limits. The model can fix the script in its next turn.

## Approvals, host context and run logs

```ts
anthropicTools(code, {
  approve: async (pending) =>
    (await askTheUser(pending)) ? { kind: "allow" } : { kind: "deny", reason: "The user said no." },
  context: () => ({ userId: session.userId }),
  onRun: (run) => auditLog.write(run.journal),
});
```

- `approve` answers a tool call that a lockgate rule sent to a human. The run
  continues from where it stopped. Without `approve`, every such call is denied.
- `context` reaches your tools and rules, never the sandbox.
- `onRun` receives every finished run with its journal.

## Approval in a later request

`approve` answers while the tool call waits. In a web application the person
often answers in a later request. Use `start` and `resume` for that:

```ts
const step = await tools.start(toolUse);
if (step.status === "waiting") {
  await db.save(step.waiting); // plain JSON
  return showToThePerson(step.waiting.pending); // the tool, its input, its effect
}
toolResults.push(step.result);
```

In the request that brings the answer:

```ts
const step = await tools.resume(await db.take(id), { kind: "allow" });
```

`resume` returns the `tool_result` block, or `waiting` again when the script
reaches another call that needs a person. Tool calls that already ran do not
run again. `start` and `resume` do not call `approve`. The SDK's tool runner
cannot stop in the middle, so this needs a loop of your own.

Keep the waiting call on your server: whoever can change it can change what the
run does. Resuming the same copy twice is
refused. By default only within one process: with several, pass
`codeMode({ store: { resumes } })` backed by a shared store. `context` is built again at `resume`, so check
there that the person who answers may do so.

## Streaming

If you stream and set `eager_input_streaming: true` on the tool, the SDK may hand
you an incomplete input when the response hits `max_tokens`. `handle` returns an
error result for an input without a `code` string, but it cannot tell that a
script was cut short. Check `stop_reason` before you run tools.
