<a href="README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

# Roadmap

Each milestone must be useful by itself. No dates yet. Details are in the
[proposal](proposal.md#roadmap).

| Milestone                           | Goal                                                                              | New packages                                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **v0.1** Smallest useful version    | One real project uses it                                                          | `core`, `compiler`, `source-mcp`, `executor-quickjs`, `adapter-ai-sdk`, `testkit`, `@forceps/lockgate` |
| **v0.2** Approvals                  | `ask` decisions, suspend and resume by replaying the journal                      | `adapter-mcp`, `adapter-anthropic`, `adapter-openai`                                                   |
| **v0.3** More sandboxes, large APIs | `search` + `execute` mode                                                         | `executor-subprocess`, `executor-e2b`, `executor-vercel-sandbox`, `source-openapi`                     |
| **v0.4** Developer experience       | OpenTelemetry exporter, inferred output types, published benchmarks               | `otel`, `benchmarks/`                                                                                  |
| **v0.5** Ecosystem                  | Reference harness, more adapters and executors                                    | `adapter-openai-agents`, `adapter-langchain`, `adapter-mastra`, `executor-cloudflare`, `examples/`     |
| **v1.0** Stable format              | Freeze `ToolDescriptor`, the policy format and the journal format; publish an RFC | none                                                                                                   |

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
- [x] Fake executor for unit tests
- [x] QuickJS executor with hard limits
- [x] MCP source
- [x] AI SDK adapter
- [x] Console reporter

## Built ahead of their milestone

- [x] `search` + `execute` mode (v0.3): `codeMode({ api: "search" })`. See
      [decision 0026](decisions/0026-search-mode.md).
- [x] `source-openapi` (v0.3): one tool per operation of an OpenAPI 3 document,
      served over HTTP with OAuth by `mcpHttpHandler`, with `requireScopes` in the
      policy. See [decision 0030](decisions/0030-serve-an-api-over-mcp.md).
- [x] Direct tools: `codeMode({ direct })` lets the model make one call without a script.
      See [decision 0027](decisions/0027-direct-tools.md).
- [x] Published benchmarks (v0.4): [benchmarks.md](benchmarks.md), from `benchmarks/`.
- [x] `examples/` (v0.5): one runnable example per adapter.
- [x] Quotas across runs and metering: `codeMode({ quotas, quotaStore })` and
      `usageOf(journal)`. See [decision 0029](decisions/0029-quotas.md).
- [x] Data-flow rules: tools label their output, rules with `after` refuse or ask
      once a run has read labeled data. See [decision 0031](decisions/0031-data-flow-labels.md).
- [x] Dry runs and approved plans: `code.plan` simulates the writes, and
      `execute(..., { approvedPlan })` makes exactly those changes without asking
      about each. Every call gets an idempotency key. See
      [decision 0032](decisions/0032-dry-runs-and-idempotency.md).
- [x] OpenTelemetry exporter (v0.4): `@forceps/lockgate-otel`, a listener that turns runs into traces.
- [x] Command line: `@forceps/lockgate-cli` shows the prompt and typings, runs a script
      without a model, and prints or renders a stored journal.

- [x] Easier first use: `codeTool({ tools })` for the common setup, `fromAiSdkTools`,
      `fromLangChainTools` and `fromOpenAIAgentsTools` for tools a host already has, hints
      under the denials that come from the setup, and the `lockgate` command with `init` in
      the main package. See [decision 0033](decisions/0033-easier-first-use.md).
- [x] Easier after the first run: `terminalApprove()` for development, `lockgate init --adapter`
      for an agent that runs, one function per adapter, `code.close()`, and guides that use
      `codeTool`. See [decision 0034](decisions/0034-easier-after-the-first-run.md).
- [x] What an integration asked for: a type check made for scripts, `forModel` and a limit of
      their own for direct tools, `codemode.show` for results that go to the user, shared
      types declared once, `fromAiSdkTools` with a function, AI SDK 6 and 7, and
      `@forceps/lockgate/next`. See
      [decision 0035](decisions/0035-what-an-integration-asked-for.md).
- [x] An API that reads without the docs: `codeTool` has one key per question (`tools`,
      `rules`, `show`, `sandbox`, `check`, `prompt`, `store`, `watch`), limits are rules, and
      facts about a tool are on the tool. See
      [decision 0036](decisions/0036-an-api-that-reads-without-the-docs.md).

## Adapters

An adapter is one function from lockgate's `CodeTool` to a framework's tool
format. It holds no logic of its own. Every adapter does the same five things:

1. Shows the model lockgate's prompt and input schema.
2. Returns the script's value when a run completes.
3. Gives a failed run back to the model as a tool error, with the line and the
   code around it, so the model can fix the script.
4. Answers a suspended run through the host's `approve` function and resumes it.
   With no `approve`, the answer is no.
5. Passes the framework's abort signal and the host's context into the run, and
   hands every finished run with its journal to `onRun`.

| Package                 | For                        | Milestone | What it returns                                                                          |
| ----------------------- | -------------------------- | --------- | ---------------------------------------------------------------------------------------- |
| `adapter-ai-sdk`        | Vercel AI SDK              | v0.1 done | A tool for `generateText`, `streamText` and agents                                       |
| `adapter-mcp`           | Any MCP client             | v0.2 done | An MCP server with one `code` tool                                                       |
| `adapter-anthropic`     | Anthropic SDK              | v0.2 done | A tool definition, a handler for `tool_use` blocks, and a tool for the SDK's tool runner |
| `adapter-openai`        | OpenAI SDK                 | v0.2 done | Function tool definitions and handlers for the Responses and Chat Completions APIs       |
| `adapter-openai-agents` | OpenAI Agents SDK          | v0.5 done | A tool for an agent                                                                      |
| `adapter-langchain`     | LangChain.js and LangGraph | v0.5 done | A structured tool                                                                        |
| `adapter-mastra`        | Mastra                     | v0.5      | A tool for an agent or a workflow                                                        |

Why this order:

- **`adapter-mcp` comes first** because it reaches the most hosts with one
  package. Claude Code, Claude Desktop, Cursor and every agent framework with an
  MCP client can use it, with no adapter of their own.
- **`adapter-anthropic` and `adapter-openai`** serve projects that call a model
  provider's SDK directly and have no framework.
- **The framework adapters wait** until someone asks. Most of these frameworks
  accept MCP tools or AI SDK tools already.

Work that all adapters share:

- **Done: the suspend-and-resume loop is in core** as `runToEnd`. Both adapters
  use it.
- **Done: approval across requests.** `startCall` and `resumeCall` in core stop
  a run at the tool call that needs a person, and continue it in a later
  request from a `WaitingCall`, which is plain JSON. The Anthropic, OpenAI and
  AI SDK adapters expose it. The MCP adapter asks the person at the client
  instead. See [decision 0020](decisions/0020-approval-across-requests.md).
- **Done: an adapter conformance suite in `testkit`.**
  `describeAdapterConformance` checks the five points above. Every adapter
  runs it. See [decision 0021](decisions/0021-adapter-conformance.md).

## Open questions

- Who is the first user: product agents in SaaS apps, or coding CLIs?
- Which real project uses v0.1 first?
- Own sandbox security, or delegate it fully to remote providers?
- The compiler needs Node, because it reads TypeScript's library files from disk. Should it run on other runtimes too?
