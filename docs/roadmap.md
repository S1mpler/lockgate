<a href="README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

# Roadmap

Each milestone must be useful by itself. No dates yet. Details are in the
[proposal](proposal.md#roadmap).

| Milestone                           | Goal                                                                              | New packages                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **v0.1** Smallest useful version    | One real project uses it                                                          | `core`, `compiler`, `source-mcp`, `executor-quickjs`, `adapter-ai-sdk`, `testkit`, `lockgate` |
| **v0.2** Approvals                  | `ask` decisions, suspend and resume by replaying the journal                      | `adapter-anthropic`, `adapter-openai`                                                         |
| **v0.3** More sandboxes, large APIs | `search` + `execute` mode                                                         | `executor-subprocess`, `executor-e2b`, `executor-vercel-sandbox`, `source-openapi`            |
| **v0.4** Developer experience       | OpenTelemetry exporter, inferred output types, published benchmarks               | `otel`, `benchmarks/`                                                                         |
| **v0.5** Ecosystem                  | Reference harness, more adapters and executors                                    | `adapter-mastra`, `executor-cloudflare`, `examples/`                                          |
| **v1.0** Stable format              | Freeze `ToolDescriptor`, the policy format and the journal format; publish an RFC | none                                                                                          |

## v0.1 scope

In build order. The first four items decide the shape of everything after them.

- [x] Event types and the journal, with a format version
- [x] `ToolDescriptor` with required `effects` and `effectsSource`; `defineTool` with Standard Schema
- [x] Bridge wire protocol
- [x] Host context passed per run to `invoke` and policy rules
- [x] `Executor` interface with capabilities, cancellation and `RunError`
- [x] Registry and `.d.ts` generation
- [x] Compiler: strip types, type-check against the generated `.d.ts`
- [x] Policy with named rules; allow, deny and ask
- [x] `codeMode()` returning a framework-neutral `CodeTool`
- [x] Suspend and resume by replaying the journal (planned for v0.2, built with core)
- [x] Executor conformance suite
- [ ] Fake executor for unit tests
- [x] QuickJS executor with hard limits
- [x] MCP source
- [ ] AI SDK adapter
- [ ] Console reporter

## Open questions

- Who is the first user: product agents in SaaS apps, or coding CLIs?
- Which real project uses v0.1 first?
- Own sandbox security, or delegate it fully to remote providers?
- The compiler needs Node, because it reads TypeScript's library files from disk. Should it run on other runtimes too?
