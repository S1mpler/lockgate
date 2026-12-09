<p align="center"><img src="https://raw.githubusercontent.com/S1mpler/lockgate/main/assets/brand/png/icon/lockgate-icon-black-128.png" alt="" width="72"></p>

# lockgate

One install for the common setup. It re-exports the scoped packages:

| Import                            | From                                      |
| --------------------------------- | ----------------------------------------- |
| `@forceps/lockgate`               | `@forceps/lockgate-core`                  |
| `@forceps/lockgate/compiler`      | `@forceps/lockgate-compiler`              |
| `@forceps/lockgate/quickjs`       | `@forceps/lockgate-executor-quickjs`      |
| `@forceps/lockgate/mcp`           | `@forceps/lockgate-source-mcp`            |
| `@forceps/lockgate/ai-sdk`        | `@forceps/lockgate-adapter-ai-sdk`        |
| `@forceps/lockgate/mcp-server`    | `@forceps/lockgate-adapter-mcp`           |
| `@forceps/lockgate/anthropic`     | `@forceps/lockgate-adapter-anthropic`     |
| `@forceps/lockgate/openai`        | `@forceps/lockgate-adapter-openai`        |
| `@forceps/lockgate/openai-agents` | `@forceps/lockgate-adapter-openai-agents` |
| `@forceps/lockgate/langchain`     | `@forceps/lockgate-adapter-langchain`     |

Install the scoped packages directly if you want only some of them.

`codeMode` from this package uses the TypeScript compiler by default. With
`@forceps/lockgate-core` alone, the default is plain JavaScript.

## The common setup in one call

```ts
import { codeTool } from "@forceps/lockgate";

const code = await codeTool({ tools: [listInvoices, mcp("https://crm.example.com/mcp")] });
```

`codeTool` loads the tools and uses the QuickJS sandbox, the TypeScript compiler
and the default rules. Every default can be replaced:

| Option    | What it is                                                           |
| --------- | -------------------------------------------------------------------- |
| `tools`   | What scripts can call: tools from `defineTool`, and sources          |
| `rules`   | What they may do: `allow`, `ask`, `deny` and `limit`                 |
| `show`    | What they can show the user without passing it through the model     |
| `sandbox` | Where they run: `executor`, and limits such as `timeout: "20s"`      |
| `check`   | How they are checked: `"script"`, `"strict"`, `"off"`, or a compiler |
| `prompt`  | What the model reads: `discovery: "search"`, `describe`              |
| `store`   | Where shared state lives: `limits`, `resumes`                        |
| `watch`   | Who watches: one event listener, or a list                           |

QuickJS is loaded only when you give no `sandbox.executor`.

`await code.close()` closes every source the code tool loaded, such as the
connection to an MCP server.

`codeTool` warns once, on `console.warn`, when tools declare no output: scripts
get `any` for their results. Pass `onWarning` to send the warning elsewhere.

## Next.js

`@forceps/lockgate/next` has what `next.config` needs to run lockgate in a
route or a serverless function. It imports nothing:

```ts
import { lockgateServerPackages, lockgateTraceFiles } from "@forceps/lockgate/next";

export default {
  serverExternalPackages: lockgateServerPackages,
  outputFileTracingIncludes: { "/api/chat": lockgateTraceFiles() },
};
```

See [Next.js and serverless](https://s1mpler.github.io/lockgate/docs/guide/nextjs).

## An `approve` for development

The default rules ask a person before a write. `terminalApprove()` is that
person while you develop: it asks at the terminal of the process, one question
at a time. Without a terminal, its answer is no.

```ts
import { terminalApprove } from "@forceps/lockgate";
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";

const tools = aiSdkTools(code, { approve: terminalApprove() });
```

A deployed application asks its own user instead.

## The command line

This package has the `lockgate` command of `@forceps/lockgate-cli`:

```sh
npx lockgate init --adapter ai-sdk
npx lockgate typings lockgate.config.ts
```
