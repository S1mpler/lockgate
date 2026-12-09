# Installation

## Requirements

- **Node.js 22 or later.** Every package is ESM only.
- **TypeScript is optional** in your project. The types ship with the packages.

`@forceps/lockgate-core` has no runtime dependencies and also runs on Bun, Deno
and Workers. The TypeScript compiler and the QuickJS executor need Node.

## One install for the common setup

::: code-group

```sh [npm]
npm install @forceps/lockgate
```

```sh [pnpm]
pnpm add @forceps/lockgate
```

```sh [yarn]
yarn add @forceps/lockgate
```

```sh [bun]
bun add @forceps/lockgate
```

:::

`@forceps/lockgate` re-exports the scoped packages under one name:

| Import                            | From                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `@forceps/lockgate`               | [`@forceps/lockgate-core`](/packages/core)                                   |
| `@forceps/lockgate/compiler`      | [`@forceps/lockgate-compiler`](/packages/compiler)                           |
| `@forceps/lockgate/quickjs`       | [`@forceps/lockgate-executor-quickjs`](/packages/executor-quickjs)           |
| `@forceps/lockgate/mcp`           | [`@forceps/lockgate-source-mcp`](/packages/source-mcp)                       |
| `@forceps/lockgate/openapi`       | [`@forceps/lockgate-source-openapi`](/packages/source-openapi)               |
| `@forceps/lockgate/ai-sdk`        | [`@forceps/lockgate-adapter-ai-sdk`](/packages/adapter-ai-sdk)               |
| `@forceps/lockgate/mcp-server`    | [`@forceps/lockgate-adapter-mcp`](/packages/adapter-mcp)                     |
| `@forceps/lockgate/anthropic`     | [`@forceps/lockgate-adapter-anthropic`](/packages/adapter-anthropic)         |
| `@forceps/lockgate/openai`        | [`@forceps/lockgate-adapter-openai`](/packages/adapter-openai)               |
| `@forceps/lockgate/openai-agents` | [`@forceps/lockgate-adapter-openai-agents`](/packages/adapter-openai-agents) |
| `@forceps/lockgate/langchain`     | [`@forceps/lockgate-adapter-langchain`](/packages/adapter-langchain)         |
| `@forceps/lockgate/next`          | The lists for [`next.config`](/guide/nextjs)                                 |

`codeTool` and `codeMode` from `@forceps/lockgate` let the model write TypeScript
and check it before a run. With `@forceps/lockgate-core` alone, the model writes plain
JavaScript.

## Your framework's SDK

Adapters use the SDK of their framework as an optional peer dependency. Install
the one you use:

| Adapter       | Install                                   |
| ------------- | ----------------------------------------- |
| Vercel AI SDK | `npm install ai@7`, or `ai@6`             |
| Anthropic SDK | `npm install @anthropic-ai/sdk@1`         |
| OpenAI SDK    | `npm install openai@7`                    |
| OpenAI Agents | `npm install @openai/agents`              |
| LangChain     | `npm install @langchain/core@1 langchain` |
| MCP server    | nothing more: the MCP SDK is a dependency |

## A schema library

`defineTool` takes any [Standard Schema](https://standardschema.dev): Zod,
Valibot or ArkType. Install the one you already use:

```sh
npm install zod
```

Zod 3 validates but cannot produce the JSON Schema the model's types come from.
Use [`withJsonSchema`](/guide/tools#a-schema-library-that-cannot-produce-json-schema),
or keep your AI SDK tools and convert them with `fromAiSdkTools`.

## Only the parts you need

`@forceps/lockgate` installs every adapter, both sources and the command line,
with what they depend on: the MCP SDK and an OpenAPI parser among them. That is
convenient while you build. For production, install the pieces you import. The
usual set is core, the sandbox, the compiler and one adapter:

```sh
npm install @forceps/lockgate-core @forceps/lockgate-executor-quickjs @forceps/lockgate-compiler @forceps/lockgate-adapter-ai-sdk
```

```ts
import { codeMode, createRegistry, defaultRules } from "@forceps/lockgate-core";
import { typescript } from "@forceps/lockgate-compiler";
import { quickjs } from "@forceps/lockgate-executor-quickjs";

const code = codeMode({
  registry: await createRegistry(tools),
  rules: defaultRules(),
  sandbox: { executor: quickjs() },
  compiler: typescript(),
});
```

Importing `codeTool` from `@forceps/lockgate` loads only what a run uses:
`terminalApprove` loads the command line when it is first called, not when the
package is imported.

Every package depends only on `@forceps/lockgate-core`, never on another one.

## Next

Continue with the [quick start](/guide/getting-started).
