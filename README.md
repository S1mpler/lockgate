# lockgate

Code Mode for the agent you already have.

lockgate replaces many separate tool calls with one `code` tool. The model writes
TypeScript against a typed API generated from your tools, a sandbox runs it, and
every tool call goes back through a policy before your host runs the real tool.
Only the script's final result enters the model's context.

It is a component, not a harness. Your agent loop, prompts, memory and UI stay
the same. lockgate works on plain Node with any model and any sandbox.

> **Status: pre-alpha.** Nothing is implemented yet. This repository holds the
> design and the package layout. See the [roadmap](docs/roadmap.md).

## Planned usage

```ts
const registry = await createRegistry([
  mcp("https://crm.example.com/mcp"),
  zodTools({ getVessel, getCharterRates }),
]);

const code = codeMode({ registry, executor: quickjs(), policy: defaultPolicy() });

await generateText({ model, tools: { code: code.asAiSdkTool() }, prompt });
```

## Packages

| Package                                                   | Purpose                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@lockgate/core`](packages/core)                         | Tool descriptors, registry, `.d.ts` generation, policies, the `code` tool |
| [`@lockgate/source-mcp`](packages/source-mcp)             | Load tools from MCP servers                                               |
| [`@lockgate/source-zod`](packages/source-zod)             | Define tools with Zod schemas                                             |
| [`@lockgate/executor-quickjs`](packages/executor-quickjs) | In-process QuickJS (WASM) sandbox                                         |
| [`@lockgate/adapter-ai-sdk`](packages/adapter-ai-sdk)     | Use the `code` tool with the Vercel AI SDK                                |

## Documentation

- [Proposal](docs/proposal.md): the problem, the design and the risks
- [Architecture](docs/architecture.md): how the packages fit together
- [Roadmap](docs/roadmap.md)
- [Decisions](docs/decisions): why the repository looks the way it does
- [Security](SECURITY.md): the threat model and how to report a vulnerability

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
