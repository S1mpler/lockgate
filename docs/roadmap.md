# Roadmap

Each milestone must be useful by itself. No dates yet. Details are in the
[proposal](proposal.md#roadmap).

| Milestone                           | Goal                                                             | New packages                                                                       |
| ----------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **v0.1** Smallest useful version    | One real project uses it                                         | `core`, `source-mcp`, `source-zod`, `executor-quickjs`, `adapter-ai-sdk`           |
| **v0.2** Approvals                  | `ask` decisions, suspend and resume through replay               | `adapter-anthropic`, `adapter-openai`                                              |
| **v0.3** More sandboxes, large APIs | `search` + `execute` mode                                        | `executor-subprocess`, `executor-e2b`, `executor-vercel-sandbox`, `source-openapi` |
| **v0.4** Developer experience       | OpenTelemetry spans, inferred output types, published benchmarks | `benchmarks/`                                                                      |
| **v0.5** Ecosystem                  | Plugin API for third-party executors, reference harness          | `adapter-mastra`, `executor-cloudflare`, `examples/`                               |
| **v1.0** Stable format              | Freeze `ToolDescriptor` and the policy format, publish an RFC    | none                                                                               |

## v0.1 scope

- [ ] `ToolDescriptor`, `ToolSource`, registry
- [ ] `.d.ts` generation from descriptors
- [ ] `Executor` interface and `RunError` with line and code excerpt
- [ ] QuickJS executor with hard limits
- [ ] allow/deny policy
- [ ] MCP and Zod sources
- [ ] AI SDK adapter
- [ ] Basic trace

## Open questions

- Who is the first user: product agents in SaaS apps, or coding CLIs?
- Which real project uses v0.1 first?
- Own sandbox security, or delegate it fully to remote providers?
- JSON Schema or Standard Schema as the internal schema type?
