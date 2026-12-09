# Next.js and serverless

lockgate runs on the server: in a route handler, a server action or a function
on Vercel or AWS Lambda. Two of its parts need a word in the configuration,
because a bundler cannot follow them:

- the QuickJS sandbox is WebAssembly, which its package reads from a file next
  to its own code;
- the packages are ESM and load each other when the first run needs them.

The TypeScript compiler needs nothing: the library declarations it checks
scripts against are inside the package as text, so no file has to be on disk.

## The configuration

`@forceps/lockgate/next` has the two lists. It imports nothing, so a config
file can load it:

```ts
// next.config.ts
import { lockgateServerPackages, lockgateTraceFiles } from "@forceps/lockgate/next";

export default {
  serverExternalPackages: lockgateServerPackages,
  outputFileTracingIncludes: {
    "/api/chat": lockgateTraceFiles(),
  },
};
```

| Export                   | For                         | What it is                                                           |
| ------------------------ | --------------------------- | -------------------------------------------------------------------- |
| `lockgateServerPackages` | `serverExternalPackages`    | The packages Next.js loads from `node_modules` and does not bundle.  |
| `lockgateTraceFiles()`   | `outputFileTracingIncludes` | Globs for the sandbox's WebAssembly, for npm, Yarn and pnpm layouts. |

List every route that runs the code tool under `outputFileTracingIncludes`. A
route that is missing fails on the first run in the deployed function, not in
`next dev`, with an error that the `.wasm` file was not found.

With another bundler, do the same two things: keep these packages external, and
copy the files `lockgateTraceFiles()` names into the function.

::: warning Checked against the packages, not a deployment
The lists are tested against the packages lockgate installs. If a deployment
still misses a file, add its path to `outputFileTracingIncludes` and
[open an issue](https://github.com/S1mpler/lockgate/issues).
:::

## One code tool per process

`codeTool` loads the tools, starts the sandbox and loads the compiler. Do that
once, not on every request:

```ts
// lib/code.ts
import { codeTool } from "@forceps/lockgate";
import { fromAiSdkTools } from "@forceps/lockgate/ai-sdk";
import { toolsFor, type Session } from "./tools";

export const code = codeTool<Session>({
  tools: [
    fromAiSdkTools((session: Session) => toolsFor(session), {
      namespace: "app",
      effects: { listPositions: "read", getVessel: "read" },
    }),
  ],
});
```

`code` is a promise that every request awaits. What belongs to one request, the
user or the tenant, goes into the
[host context](/guide/tools#host-context) of each run, and
[`fromAiSdkTools` builds the tools for it](/guide/tools#tools-that-close-over-the-request).

The first run in a new function instance takes longer: the sandbox and the
compiler load then. A run has `limits.timeoutMs` of wall-clock time, 30 seconds
by default. Keep it under the time limit of your function.

## A chat route and its UI

The route gives the model the code tool. `runDetails` makes each tool result
carry what the UI wants, and the model still reads only the script's value:

```ts
// app/api/chat/route.ts
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { aiSdkTools, runDetails } from "@forceps/lockgate/ai-sdk";
import { code } from "@/lib/code";
import { sessionOf } from "@/lib/session";

export async function POST(request: Request) {
  const { messages }: { messages: UIMessage[] } = await request.json();
  const session = await sessionOf(request);

  const result = streamText({
    model: "anthropic/claude-sonnet-5-5",
    messages: await convertToModelMessages(messages),
    tools: aiSdkTools(await code, { output: runDetails, context: () => session }),
    stopWhen: stepCountIs(10),
  });
  return result.toUIMessageStreamResponse();
}
```

The page renders the `code` step from the parts of each message:

```tsx
// app/page.tsx
"use client";
import { useChat } from "@ai-sdk/react";
import type { RunDetails } from "@forceps/lockgate/ai-sdk";

export default function Chat() {
  const { messages, sendMessage } = useChat();

  return messages.map((message) => (
    <article key={message.id}>
      {message.parts.map((part, index) => {
        if (part.type === "text") return <p key={index}>{part.text}</p>;
        if (part.type !== "tool-code") return null;
        if (part.state === "output-error") return <p key={index}>Retrying: {part.errorText}</p>;
        if (part.state !== "output-available") return <p key={index}>Working…</p>;

        const run = part.output as RunDetails;
        return (
          <section key={index}>
            <p>Used {run.tools.join(", ")}</p>
            {run.artifacts.map((artifact, at) => (
              <Artifact key={at} name={artifact.name} value={artifact.value} />
            ))}
          </section>
        );
      })}
    </article>
  ));
}
```

`run.tools` names the tools the script called. `run.artifacts` is what the
script [showed the user](/guide/artifacts): your `Artifact` component renders
each by its name. `part.input.code` is the script itself, if you want to show
it.

## A run that waits for a person

A function ends with its request, so a run cannot wait in memory for an
approval. Use
[approval across requests](/packages/adapter-ai-sdk#approval-in-a-later-request):
the run stops, its state goes into your store, and a later request continues it.
