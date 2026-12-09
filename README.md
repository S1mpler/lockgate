<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/lockgate-logo-white.svg">
    <img src="assets/brand/svg/lockgate-logo-black.svg" alt="lockgate" width="340">
  </picture>
</h1>

<p align="center"><strong>Code Mode for the agent you already have.</strong></p>

<p align="center">
  <a href="docs/README.md">Docs</a> ·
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

> **Status: pre-alpha.** Every v0.1 package works: core, the TypeScript compiler,
> the QuickJS executor, the MCP source and the AI SDK adapter. Nothing is
> published to npm yet. See the [roadmap](docs/roadmap.md).

## Usage

```ts
import { codeMode, consoleReporter, createRegistry, defaultPolicy, defineTool } from "lockgate";
import { aiSdkTool } from "lockgate/ai-sdk";
import { mcp } from "lockgate/mcp";
import { quickjs } from "lockgate/quickjs";

const getVessel = defineTool({
  name: "fleet.getVessel",
  description: "Get a vessel by its IMO number.",
  effects: "read",
  input: z.object({ imo: z.string() }), // any Standard Schema: Zod, Valibot, ArkType
  invoke: ({ imo }) => fleet.get(imo),
});

const registry = await createRegistry([mcp("https://crm.example.com/mcp"), getVessel]);

const code = codeMode({
  registry,
  executor: quickjs(),
  policy: defaultPolicy(),
  onEvent: consoleReporter(), // prints every step of a run, live
});

await generateText({ model, prompt, tools: { code: aiSdkTool(code) }, stopWhen: stepCountIs(10) });
```

## Packages

| Package                                                             | Purpose                                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`lockgate`](packages/lockgate)                                     | One install for the common setup; re-exports the packages below                                        |
| [`@lockgate/core`](packages/core)                                   | Tool descriptors, `defineTool`, registry, `.d.ts` generation, policies, event journal, the `code` tool |
| [`@lockgate/compiler`](packages/compiler)                           | Strips types from the model's TypeScript and type-checks it before a run                               |
| [`@lockgate/source-mcp`](packages/source-mcp)                       | Load tools from MCP servers                                                                            |
| [`@lockgate/executor-quickjs`](packages/executor-quickjs)           | In-process QuickJS (WASM) sandbox                                                                      |
| [`@lockgate/adapter-ai-sdk`](packages/adapter-ai-sdk)               | Use the `code` tool with the Vercel AI SDK                                                             |
| [`@lockgate/adapter-mcp`](packages/adapter-mcp)                     | Serve the `code` tool to any MCP client: Claude Code, Cursor, agent frameworks                         |
| [`@lockgate/adapter-anthropic`](packages/adapter-anthropic)         | Use the `code` tool with the Anthropic SDK, in your own loop or its tool runner                        |
| [`@lockgate/adapter-openai`](packages/adapter-openai)               | Use the `code` tool with the OpenAI SDK: Responses and Chat Completions                                |
| [`@lockgate/adapter-openai-agents`](packages/adapter-openai-agents) | Use the `code` tool as a tool of an OpenAI Agents SDK agent                                            |
| [`@lockgate/adapter-langchain`](packages/adapter-langchain)         | Use the `code` tool with LangChain.js and LangGraph                                                    |
| [`@lockgate/testkit`](packages/testkit)                             | Conformance tests for executors, and a fake executor for unit tests                                    |

## Documentation

Start at the [docs index](docs/README.md).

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
