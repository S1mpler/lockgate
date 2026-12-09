# @forceps/lockgate-adapter-openai

The lockgate code tool for the [OpenAI SDK](https://github.com/openai/openai-node).

```ts
import { openaiTools } from "@forceps/lockgate-adapter-openai";

const tools = openaiTools(code);
```

`code` is what `codeMode()` returns. `tools` serves both of OpenAI's APIs. With [`direct`](https://s1mpler.github.io/lockgate/docs/guide/direct-tools), the tools the model may call directly come with it.
The package needs `openai` version 7. It only uses the SDK's types, so it adds no
code of the SDK to your bundle.

## Responses API

```ts
let input: ResponseInput = [{ role: "user", content: "Which customers have overdue invoices?" }];
let previousResponseId: string | undefined;

while (true) {
  const response = await client.responses.create({
    model,
    tools: tools.responses.definitions,
    input,
    ...(previousResponseId && { previous_response_id: previousResponseId }),
  });

  const calls = response.output.filter((item) => item.type === "function_call");
  if (calls.length === 0) break;

  input = await Promise.all(calls.map((call) => tools.responses.handle(call)));
  previousResponseId = response.id;
}
```

`handle` returns the `function_call_output` item for one `function_call` item.

## Chat Completions API

```ts
const completion = await client.chat.completions.create({
  model,
  tools: tools.chat.definitions,
  messages,
});

const message = completion.choices[0].message;
messages.push(message);
for (const toolCall of message.tool_calls ?? []) {
  if (toolCall.type === "function") messages.push(await tools.chat.handle(toolCall));
}
```

`handle` returns the `tool` message for one tool call.

## What the model receives

- **A completed run:** the script's value as JSON text.
- **A failed run:** text that starts with `Error:`, with the message, the line and
  the code around it. OpenAI's tool outputs have no error flag, so the text is
  the only signal. This covers type errors, runtime errors, denied calls and
  limits.

`handle` never throws for a failed run. Arguments that are not JSON, or have no
`code` string, also come back as an `Error:` text.

## Approvals, host context and run logs

```ts
openaiTools(code, {
  approve: async (pending) =>
    (await askTheUser(pending)) ? { kind: "allow" } : { kind: "deny", reason: "The user said no." },
  context: () => ({ userId: session.userId }),
  onRun: (run) => auditLog.write(run.journal),
});
```

- `approve` answers a tool call that a lockgate rule sent to a human. Without
  it, every such call is denied.
- `context` reaches your tools and rules, never the sandbox.
- `onRun` receives every finished run with its journal.

## Approval in a later request

`approve` answers while the function call waits. In a web application the
person often answers in a later request. Use `start` and `resume` for that.
Both `responses` and `chat` have them:

```ts
const step = await tools.responses.start(call);
if (step.status === "waiting") {
  await db.save(step.waiting); // plain JSON
  return showToThePerson(step.waiting.pending); // the tool, its input, its effect
}
input.push(step.output);
```

In the request that brings the answer:

```ts
const step = await tools.responses.resume(await db.take(id), { kind: "allow" });
```

`resume` returns the output for the API, or `waiting` again when the script
reaches another call that needs a person. Tool calls that already ran do not
run again. `start` and `resume` do not call `approve`.

Keep the waiting call on your server: whoever can change it can change what the
run does. Resuming the same copy twice is
refused. By default only within one process: with several, pass
`codeMode({ store: { resumes } })` backed by a shared store. `context` is built again at `resume`, so check
there that the person who answers may do so.

## Strict mode

The definitions set `strict: false`, so OpenAI takes lockgate's input schema
unchanged. The schema has one required string, `code`.
