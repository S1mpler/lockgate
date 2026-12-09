# lockgate with the OpenAI SDK

The same support desk agent as [`../ai-sdk-app`](../ai-sdk-app), with the same
shop and data, on the [OpenAI SDK](https://github.com/openai/openai-node) and its
Responses API. The model gets one tool, `code`. It writes a script against the
shop's typed API, lockgate runs the script in a QuickJS sandbox, and every shop
call the script makes passes a policy: reads run, refunds ask you first, deleting
a customer is refused.

## Run it

Use Node 22.18 or later: it runs the TypeScript directly.

```sh
cd examples/openai-sdk-app
npm install
cp .env.example .env
```

Put your key in `.env` as `OPENAI_API_KEY=sk-...`. Git ignores `.env`, and
`npm start` loads it. A key in the environment works too, and wins over the file.
`MODEL` picks another model, and `OPENAI_BASE_URL` another OpenAI-compatible endpoint.

```sh
npm start
```

Things to ask:

- Refund Globex's damaged orders.
- Which customer has spent the most on delivered orders?
- Delete Initech. (The policy refuses it, and the model says so.)

Each finished run leaves its journal in `runs/<run id>.json`: every script, tool
call, decision and result.

## How it is built

Read [`src/main.ts`](src/main.ts) first. It is the whole integration, in four steps:
the tools go into a registry, `codeMode` makes one code tool over them, `openaiTool`
adapts it to the OpenAI SDK, and a plain Responses API loop uses it. The OpenAI SDK
has no tool loop of its own, so `main.ts` runs one: call the model, hand each
function call to `codeTool.responses.handle`, send the outputs back.

The other files are the app around it:

| File                                 | What it is                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| [`src/shop.ts`](src/shop.ts)         | The shop's tools and data, with `defineTool`, Zod schemas and declared effects |
| [`src/terminal.ts`](src/terminal.ts) | The chat prompt, the approval question and the printed scripts                 |
| [`src/journal.ts`](src/journal.ts)   | Saves the journal of each finished run                                         |

`shop.ts` and `journal.ts` are the same files as in the AI SDK example, so each
example stays a project you can copy on its own.

A failed script does not throw. The model gets text that starts with `Error:`, with
the line of its script, and can fix it in the next turn.

For the Chat Completions API, use `codeTool.chat` instead of `codeTool.responses`.
For approvals that arrive in a later request, as in a web app, use `start` and
`resume` instead of `handle` and `approve`.
