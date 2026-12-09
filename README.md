<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/lockgate-logo-white.svg">
    <img src="assets/brand/svg/lockgate-logo-black.svg" alt="lockgate" width="340">
  </picture>
</h1>

<p align="center"><strong>Code Mode for the agent you already have.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@forceps/lockgate"><img src="https://img.shields.io/npm/v/@forceps/lockgate?label=npm" alt="npm version"></a>
  <a href="https://github.com/S1mpler/lockgate/actions/workflows/ci.yml"><img src="https://github.com/S1mpler/lockgate/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/S1mpler/lockgate/actions/workflows/release.yml"><img src="https://github.com/S1mpler/lockgate/actions/workflows/release.yml/badge.svg?branch=main" alt="Release status"></a>
  <a href="https://github.com/S1mpler/lockgate/releases"><img src="https://img.shields.io/github/release-date/S1mpler/lockgate?label=last%20release" alt="Last release"></a>
  <a href="https://www.npmjs.com/package/@forceps/lockgate"><img src="https://img.shields.io/npm/dm/@forceps/lockgate" alt="npm downloads"></a>
  <a href="https://www.npmjs.com/package/@forceps/lockgate"><img src="https://img.shields.io/node/v/@forceps/lockgate" alt="Node version"></a>
  <a href="https://www.npmjs.com/package/@forceps/lockgate"><img src="https://img.shields.io/npm/types/@forceps/lockgate" alt="TypeScript types"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/S1mpler/lockgate" alt="License"></a>
</p>

<p align="center">
  <a href="https://s1mpler.github.io/lockgate/docs/">Documentation</a> ·
  <a href="https://s1mpler.github.io/lockgate/docs/guide/getting-started">Get started</a> ·
  <a href="https://s1mpler.github.io/lockgate/docs/api/">API</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/roadmap.md">Roadmap</a> ·
  <a href="SECURITY.md">Security</a>
</p>

lockgate replaces many separate tool calls with one `code` tool. The model writes
TypeScript against a typed API generated from your tools, a sandbox runs it, and
every tool call goes back through a policy before your host runs the real tool.
Only the script's final result enters the model's context.

It is a component, not a harness. Your agent loop, prompts, memory and UI stay
the same. lockgate works on plain Node with any model and any sandbox.

> **Status: early.** Version 0.1 is on npm. The API can still change before 1.0.
> See the [roadmap](docs/roadmap.md).

## Install

```sh
npm install @forceps/lockgate
```

The adapters need the SDK of their framework, for example `ai`, `openai` or
`@anthropic-ai/sdk`. Install the one you use.

## Usage

```ts
import { codeTool, consoleReporter, defineTool, terminalApprove } from "@forceps/lockgate";
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";
import { mcp } from "@forceps/lockgate/mcp";
import { generateText, stepCountIs } from "ai";
import { z } from "zod";

const getVessel = defineTool({
  name: "fleet.getVessel",
  description: "Get a vessel by its IMO number.",
  effects: "read",
  input: z.object({ imo: z.string() }), // any Standard Schema: Zod, Valibot, ArkType
  invoke: ({ imo }) => fleet.get(imo),
});

const code = await codeTool({
  tools: [mcp("https://crm.example.com/mcp"), getVessel],
  watch: consoleReporter(), // prints every step of a run, live
});

await generateText({
  model, // your model
  prompt,
  tools: aiSdkTools(code, { approve: terminalApprove() }), // asks you before a write
  stopWhen: stepCountIs(10),
});

await code.close(); // closes the connection to the MCP server
```

`codeTool` is the common setup in one call: the QuickJS sandbox, a type check of
the model's code, and the default rules, which run reads, ask a person before
writes and refuse destructive tools. `terminalApprove` is that person during
development: it asks at your terminal. `codeMode` takes each part from you.

To start from files that run, with an agent for your framework:

```sh
npx lockgate init --adapter ai-sdk   # or anthropic, openai, openai-agents, langchain, mcp-server
```

Every adapter has a runnable example in [`examples/`](examples).

## Keep the tools you have

Tools you already wrote for the AI SDK, LangChain or the OpenAI Agents SDK go in
as they are. Say which ones only read; the rest count as writes:

```ts
import { fromAiSdkTools } from "@forceps/lockgate/ai-sdk";

const code = await codeTool({
  tools: [fromAiSdkTools(tools, { namespace: "app", reads: ["getVessel"] })],
});
```

Then give the model the code tool in place of those tools. See
[tools you already have](https://s1mpler.github.io/lockgate/docs/guide/tools#tools-you-already-have).

## Does it save tokens?

For tasks that need many calls or much data, yes: 93% to 96% fewer input tokens
and two model turns instead of three or four in [the benchmarks](docs/benchmarks.md). A single lookup
costs more, because the code tool's prompt is larger than one tool definition.
[Direct tools](#one-call-or-a-script) let the model make that lookup without a script.

## Large APIs

With hundreds of tools, every type in the prompt costs tens of thousands of
tokens on every turn. Search mode shows only the namespaces and a `searchTools`
function; the model looks up the types it needs first:

```ts
const code = await codeTool({ tools, prompt: { discovery: "search" } });
```

## One call or a script

A script pays off for several calls or much data. For one small call it is
overhead. With `direct: true` on a tool or a source, the model can also call
those tools directly, and it picks per task: a direct call for one lookup, code
for the rest.

```ts
const code = await codeTool({
  tools: [
    mcp("https://billing.example.com/mcp", { namespace: "billing", direct: true }),
    getVessel,
  ],
});

aiSdkTools(code); // code, billing_listInvoices, billing_sendReminder, ...
```

A direct call passes the same rules and is recorded in the same journal. It
starts no sandbox, because no code runs. Together with search mode, the tools an
agent uses most need no search turn. See [decision 0027](docs/decisions/0027-direct-tools.md).

## More

- **[Showing results to the user](https://s1mpler.github.io/lockgate/docs/guide/artifacts):**
  a script puts a table or a chart in front of the person, and the model gets a note.
- **[Next.js and serverless](https://s1mpler.github.io/lockgate/docs/guide/nextjs):**
  the configuration, and a chat route with its UI.
- **[Serve your API to agents](https://s1mpler.github.io/lockgate/docs/guide/serve-your-api):**
  one typed tool per OpenAPI operation, served over MCP with OAuth.
- **[Dry runs and approved plans](https://s1mpler.github.io/lockgate/docs/guide/policies#dry-runs-and-approved-plans):**
  show a person every change a script would make, approve it once.
- **[Rules on where data goes](https://s1mpler.github.io/lockgate/docs/guide/policies#rules-on-where-data-goes),
  [limits](https://s1mpler.github.io/lockgate/docs/guide/policies#limits) and
  [MCP tool pins](https://s1mpler.github.io/lockgate/docs/guide/mcp#pins-a-tool-loads-only-as-you-reviewed-it).**

## Packages

| Package                                                                     | Version                                                                                                                                                      | Purpose                                                                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| [`@forceps/lockgate`](packages/lockgate)                                    | [![npm](https://img.shields.io/npm/v/@forceps/lockgate?label=)](https://www.npmjs.com/package/@forceps/lockgate)                                             | One install for the common setup; re-exports the packages below                                        |
| [`@forceps/lockgate-core`](packages/core)                                   | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-core?label=)](https://www.npmjs.com/package/@forceps/lockgate-core)                                   | Tool descriptors, `defineTool`, registry, `.d.ts` generation, policies, event journal, the `code` tool |
| [`@forceps/lockgate-compiler`](packages/compiler)                           | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-compiler?label=)](https://www.npmjs.com/package/@forceps/lockgate-compiler)                           | Strips types from the model's TypeScript and type-checks it before a run                               |
| [`@forceps/lockgate-source-mcp`](packages/source-mcp)                       | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-source-mcp?label=)](https://www.npmjs.com/package/@forceps/lockgate-source-mcp)                       | Load tools from MCP servers                                                                            |
| [`@forceps/lockgate-source-openapi`](packages/source-openapi)               | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-source-openapi?label=)](https://www.npmjs.com/package/@forceps/lockgate-source-openapi)               | Turn an OpenAPI 3 document into one typed tool per operation                                           |
| [`@forceps/lockgate-executor-quickjs`](packages/executor-quickjs)           | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-executor-quickjs?label=)](https://www.npmjs.com/package/@forceps/lockgate-executor-quickjs)           | In-process QuickJS (WASM) sandbox                                                                      |
| [`@forceps/lockgate-adapter-ai-sdk`](packages/adapter-ai-sdk)               | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-ai-sdk?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-ai-sdk)               | Use the `code` tool with the Vercel AI SDK                                                             |
| [`@forceps/lockgate-adapter-mcp`](packages/adapter-mcp)                     | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-mcp?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-mcp)                     | Serve the `code` tool to any MCP client: Claude Code, Cursor, agent frameworks                         |
| [`@forceps/lockgate-adapter-anthropic`](packages/adapter-anthropic)         | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-anthropic?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-anthropic)         | Use the `code` tool with the Anthropic SDK, in your own loop or its tool runner                        |
| [`@forceps/lockgate-adapter-openai`](packages/adapter-openai)               | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-openai?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-openai)               | Use the `code` tool with the OpenAI SDK: Responses and Chat Completions                                |
| [`@forceps/lockgate-adapter-openai-agents`](packages/adapter-openai-agents) | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-openai-agents?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-openai-agents) | Use the `code` tool as a tool of an OpenAI Agents SDK agent                                            |
| [`@forceps/lockgate-adapter-langchain`](packages/adapter-langchain)         | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-adapter-langchain?label=)](https://www.npmjs.com/package/@forceps/lockgate-adapter-langchain)         | Use the `code` tool with LangChain.js and LangGraph                                                    |
| [`@forceps/lockgate-testkit`](packages/testkit)                             | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-testkit?label=)](https://www.npmjs.com/package/@forceps/lockgate-testkit)                             | Conformance tests for executors and adapters, and a fake executor for unit tests                       |
| [`@forceps/lockgate-otel`](packages/otel)                                   | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-otel?label=)](https://www.npmjs.com/package/@forceps/lockgate-otel)                                   | Send every run to OpenTelemetry: a span per run and per tool call, with the policy's decision          |
| [`@forceps/lockgate-cli`](packages/cli)                                     | [![npm](https://img.shields.io/npm/v/@forceps/lockgate-cli?label=)](https://www.npmjs.com/package/@forceps/lockgate-cli)                                     | See what the model sees, run scripts without a model, and read stored journals                         |

## Documentation

**[s1mpler.github.io/lockgate/docs](https://s1mpler.github.io/lockgate/docs/)** has
the guides, a page per package and an API reference generated from the code. It
is rebuilt on every change to `main`.

The sources live in this repository: [`docs/`](docs/README.md), the package
READMEs and the guides in [`docs-site/`](docs-site).

- [Proposal](docs/proposal.md): the problem, the design and the risks
- [Architecture](docs/architecture.md): how the packages fit together
- [Roadmap](docs/roadmap.md)
- [Decisions](docs/decisions): why the repository looks the way it does
- [Security](SECURITY.md): the threat model and how to report a vulnerability
- [Brand](docs/brand.md): the logo, the mark and how to use them

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
