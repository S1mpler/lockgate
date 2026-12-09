# lockgate with the Vercel AI SDK

A support desk agent for a small online shop, in the terminal. The model gets one
tool, `code`. It writes a script against the shop's typed API, lockgate runs the
script in a QuickJS sandbox, and every shop call the script makes passes a policy:
reads run, refunds ask you first, deleting a customer is refused.

## Run it

It is a project of its own, on the published `@forceps/lockgate`. Use Node 22.18 or
later: it runs the TypeScript directly.

```sh
cd examples/ai-sdk-app
npm install
```

Then, without any key, the offline demo. A scripted stand-in plays the model, and
everything else is real: the AI SDK loop, the sandbox, the policy, your approval
and the journal. Whatever you ask, it refunds Globex's damaged orders. Answer `y`
to the first refund and `n` to the second to see both.

```sh
npm run demo
```

With a real model, as a chat. It uses the [Vercel AI Gateway](https://vercel.com/ai-gateway):

```sh
AI_GATEWAY_API_KEY=... npm start
```

`MODEL` picks another model, for example `MODEL=openai/gpt-5`. Things to ask:

- Refund Globex's damaged orders.
- Which customer has spent the most on delivered orders?
- Delete Initech. (The policy refuses it, and the model says so.)

Each finished run leaves its journal in `runs/<run id>.json`: every script, tool
call, decision and result.

## How it is built

Read [`src/main.ts`](src/main.ts) first. It is the whole integration, in four steps:
the tools go into a registry, `codeMode` makes one code tool over them, `aiSdkTool`
hands it to the AI SDK, and a plain `streamText` chat uses it.

The other files are the app around it:

| File                                             | What it is                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| [`src/shop.ts`](src/shop.ts)                     | The shop's tools and data, with `defineTool`, Zod schemas and declared effects |
| [`src/terminal.ts`](src/terminal.ts)             | The chat prompt, the approval question and the printed stream                  |
| [`src/journal.ts`](src/journal.ts)               | Saves the journal of each finished run                                         |
| [`src/demo.ts`](src/demo.ts)                     | The offline demo: installs the scripted model, then runs `main.ts` unchanged   |
| [`src/scripted-model.ts`](src/scripted-model.ts) | The scripted model, on the AI SDK's `MockLanguageModelV4`                      |

When a script fails, `aiSdkTool` throws, so the model receives the error with the
line of its script and can fix it in the next step.

`aiSdkTool` waits for `approve` inside the request. For a web app, where the
approval comes in a later request, use `aiSdkWaitingTool` from the same package.
