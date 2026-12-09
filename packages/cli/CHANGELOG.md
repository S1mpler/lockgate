# @forceps/lockgate-cli

## 0.4.0

### Minor Changes

- [#22](https://github.com/S1mpler/lockgate/pull/22) [`7d1ebba`](https://github.com/S1mpler/lockgate/commit/7d1ebba03005124edf5964a37285c3526968a6b6) Thanks [@S1mpler](https://github.com/S1mpler)! - A new shape for the API, and what an integration asked for. See decisions [0035](https://github.com/S1mpler/lockgate/blob/main/docs/decisions/0035-what-an-integration-asked-for.md) and [0036](https://github.com/S1mpler/lockgate/blob/main/docs/decisions/0036-an-api-that-reads-without-the-docs.md).

  **`codeTool` has one key per question.** Every host changes its call:

  | Before                                                                                         | Now                                                                           |
  | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
  | `policy`, `defaultPolicy()`                                                                    | `rules`, `defaultRules()`                                                     |
  | `quotas`, `quotaStore`                                                                         | `limit(tools, { per, max, every })` in `rules`, `store: { limits }`           |
  | `executor`, `limits: { timeoutMs, memoryMb, maxOutputBytes, … }`                               | `sandbox: { executor, timeout: "20s", memory: "64mb", maxOutput: "64kb", … }` |
  | `compiler: typescript(…)` on `codeTool`                                                        | `check: "script" \| "strict" \| "off"`, or a compiler                         |
  | `api: "search"`, `describe`                                                                    | `prompt: { discovery: "search", describe }`                                   |
  | `resumes`                                                                                      | `store: { resumes }`                                                          |
  | `onEvent`, `otelListener()`                                                                    | `watch: [otel(), consoleReporter()]`                                          |
  | `direct: [...]` on the code tool                                                               | `direct: true` on a tool, `direct: true \| [names]` on a source               |
  | `effects: { name: "read" }` on `fromAiSdkTools`, `fromLangChainTools`, `fromOpenAIAgentsTools` | `reads: [names]`, `destructive: [names]`                                      |

  **New.**
  - **A type check made for scripts.** The default no longer rejects a string from a variable where a tool wants one of a few values, or a parameter without a type. `check: "strict"` is the old check, with hints on those two errors.
  - **Results for the UI.** A tool's `forModel` says what the model reads of a direct call, and the host keeps the whole output. `sandbox.maxDirectOutput` limits direct calls on its own. `show: { table }` gives scripts `codemode.show.table(value)`, and a completed run lists what it showed in `artifacts`.
  - **A smaller prompt.** Object types that repeat are declared once. `alsoKnownAs` on a tool points at a definition the model already has. `nullMeansUnused` lets a script leave out properties that may be `null`.
  - **AI SDK.** `ai@6` and `ai@7`. `fromAiSdkTools` takes a function from the host context to the tools. `tools.code` is typed. `output: runDetails` gives a UI the tools a script called and what it showed. `strict` is passed on. `toolsCalledIn(journal)` and `withJsonSchema(schema, jsonSchema)`, for Zod 3, are new in core.
  - **Deployment.** The compiler reads no TypeScript file from disk. `@forceps/lockgate/next` has the lists for `next.config`. `terminalApprove` loads the command line only when called. `codeTool` warns about tools without an output schema.

  An executor of your own is not affected: `Executor` and `RunLimits` keep their shape, with the new `maxDirectOutputBytes`. A completed `CodeResult` always has `artifacts`, and `aiSdkTools` returns `AiSdkTools` in place of a plain record.

### Patch Changes

- Updated dependencies [[`7d1ebba`](https://github.com/S1mpler/lockgate/commit/7d1ebba03005124edf5964a37285c3526968a6b6)]:
  - @forceps/lockgate-core@0.4.0

## 0.3.0

### Minor Changes

- [#21](https://github.com/S1mpler/lockgate/pull/21) [`5f7ee67`](https://github.com/S1mpler/lockgate/commit/5f7ee6783f6b0cb466b9fae9cade0ec534cab57c) Thanks [@S1mpler](https://github.com/S1mpler)! - Easier after the first run.
  - `terminalApprove()` in `@forceps/lockgate` and `@forceps/lockgate-cli` is an `approve` for development: it asks at the terminal, one question at a time.
  - `lockgate init --adapter <name>` also writes `lockgate.agent.ts`, an agent that gives the code tool to a model. The adapters are `ai-sdk`, `anthropic`, `openai`, `openai-agents`, `langchain` and `mcp-server`. The starter tools now include one that writes.
  - When the CLI cannot import a TypeScript module, it says which Node loads TypeScript and how to use a loader.
  - `code.close()` closes every tool source the code tool loaded, such as the connection to an MCP server. `ToolSource` may have `close`, and `ToolRegistry` has it. `CodeTool` and `ToolRegistry` have `close` as a new required method. The CLI closes the code tool after `typings` and `run`.
  - **Breaking:** `aiSdkTool`, `anthropicTool`, `openaiTool`, `openaiAgentsTool` and `langchainTool` are removed, with the types `AnthropicTool` and `OpenAITool`. Use `aiSdkTools`, `anthropicTools`, `openaiTools`, `openaiAgentsTools` and `langchainTools`: they return the code tool and the direct tools, with and without `direct`. `tools: { code: aiSdkTool(code) }` becomes `tools: aiSdkTools(code)`. With the Anthropic and OpenAI SDKs, `definition` becomes `definitions`, and `handle` and `start` take the call with the tool's name, as the model sent it.

- [#19](https://github.com/S1mpler/lockgate/pull/19) [`8170a4c`](https://github.com/S1mpler/lockgate/commit/8170a4cb409e31f955867b3fbae57c0d6ba43abe) Thanks [@S1mpler](https://github.com/S1mpler)! - A shorter way to the first run.
  - `codeTool({ tools })` in `@forceps/lockgate` is the common setup in one call: it loads the tools and defaults to the QuickJS sandbox, the TypeScript compiler and the default policy.
  - `fromAiSdkTools`, `fromLangChainTools` and `fromOpenAIAgentsTools` turn the tools an agent already has into lockgate tools. A tool counts as `write` until `effects` names it. `frameworkTools` in core is the shared part for adapters.
  - The console reporter and `formatJournal` print a `hint:` line under a denial because the adapter has no `approve`, and under one because no policy rule matched.
  - `@forceps/lockgate` now has the `lockgate` command. `lockgate init` writes a starter module.
  - `code.untypedTools` names the tools without an output schema, and `lockgate typings` lists them. `CodeTool` has this as a new required property.

### Patch Changes

- Updated dependencies [[`5f7ee67`](https://github.com/S1mpler/lockgate/commit/5f7ee6783f6b0cb466b9fae9cade0ec534cab57c), [`8170a4c`](https://github.com/S1mpler/lockgate/commit/8170a4cb409e31f955867b3fbae57c0d6ba43abe)]:
  - @forceps/lockgate-core@0.3.0

## 0.2.0

### Minor Changes

- [#9](https://github.com/S1mpler/lockgate/pull/9) [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667) Thanks [@S1mpler](https://github.com/S1mpler)! - Two new packages. `@forceps/lockgate-cli` adds `lockgate typings` (the prompt and `.d.ts` the model sees, with their size), `lockgate run` (a script against your tools and policy, without a model) and `lockgate journal` (a stored journal as text or as a self-contained HTML timeline). `@forceps/lockgate-otel` adds `otelListener()`, which sends each run to OpenTelemetry as a run span with a child span per tool call and the policy's decision.

- [#13](https://github.com/S1mpler/lockgate/pull/13) [`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca) Thanks [@S1mpler](https://github.com/S1mpler)! - Data-flow rules. A tool labels its output with `labels`, such as `["untrusted"]`, and `mcp(server, { labels })` labels every tool of a server. Once a run has read labeled data, every later call carries the label in `call.labelsSeen`, and `allow`, `deny` and `ask` take `after` to answer only then: `deny("email.send", { after: "untrusted" })`. A run takes `labels` for data the model saw before it, and `labelsOf(journal)` returns the labels a run read, to carry into the next run. The journal records the labels and is now format version 2; version 1 journals still read.

- [#14](https://github.com/S1mpler/lockgate/pull/14) [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1) Thanks [@S1mpler](https://github.com/S1mpler)! - Dry runs and approved plans: `code.plan({ code })` runs the reads, simulates the writes with the tool's new optional `simulate` (or gives the script `null`), and returns a `Plan` of every change the script would make. Show it to a person, then `code.execute({ code }, { approvedPlan })` makes exactly those changes, each once, without asking about each one. A call outside the plan goes through the policy as usual, and a plan never overrides a denial. `code.applyPlan(journal, answer)` answers a stored dry run, once. The journal has three new events: `tool.simulated`, `run.planned` and `plan.applied`. The OpenTelemetry listener and the CLI journal page show them.

  Plan approval in adapters: every adapter takes `approvePlan` next to `approve`. Each script the model sends is dry-run first, and `approvePlan` answers its whole plan once; `approve` still answers any call outside the plan. The MCP adapter accepts `approvePlan: "ask-client"`, which shows the plan to the person at the client. `describePlan(plan)` writes a plan as text. `runToEnd` takes `{ approve, approvePlan }` as well as an `approve` function. The adapter conformance suite checks both answers.

  Idempotency keys: every call gets `ctx.idempotencyKey`, which stays the same when a resumed run makes the call again. Pass it to APIs that drop repeated writes. The OpenAPI source does this for you: every operation that is not a read sends it as an `Idempotency-Key` header. Choose another header with `idempotencyHeader`, or turn it off with `idempotencyHeader: false`.

  Breaking for code that builds a `CallContext` by hand, such as tests: set `idempotencyKey`. A `CodeTool` of your own needs `plan` and `applyPlan` methods.

### Patch Changes

- Updated dependencies [[`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca), [`eb217be`](https://github.com/S1mpler/lockgate/commit/eb217be61aa04a8a0015db0f84a28dbf49877aad), [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667), [`f74bf1f`](https://github.com/S1mpler/lockgate/commit/f74bf1f17725df106e7fda5316afde313326af4a), [`c3ce9a3`](https://github.com/S1mpler/lockgate/commit/c3ce9a3574baad9b5c3b9280977d3525cbc5dc8d), [`71683df`](https://github.com/S1mpler/lockgate/commit/71683df8378d111acf5f7eb06240330eccbb7f42), [`f3dc5a8`](https://github.com/S1mpler/lockgate/commit/f3dc5a872eef918df0b47a4411e60b0e96d21d85), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667)]:
  - @forceps/lockgate-core@0.2.0
