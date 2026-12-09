# @forceps/lockgate-adapter-mcp

## 0.2.2

### Patch Changes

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
- Updated dependencies [[`7d1ebba`](https://github.com/S1mpler/lockgate/commit/7d1ebba03005124edf5964a37285c3526968a6b6)]:
  - @forceps/lockgate-core@0.4.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`5f7ee67`](https://github.com/S1mpler/lockgate/commit/5f7ee6783f6b0cb466b9fae9cade0ec534cab57c), [`8170a4c`](https://github.com/S1mpler/lockgate/commit/8170a4cb409e31f955867b3fbae57c0d6ba43abe)]:
  - @forceps/lockgate-core@0.3.0

## 0.2.0

### Minor Changes

- [#6](https://github.com/S1mpler/lockgate/pull/6) [`eb217be`](https://github.com/S1mpler/lockgate/commit/eb217be61aa04a8a0015db0f84a28dbf49877aad) Thanks [@S1mpler](https://github.com/S1mpler)! - Direct tools: `codeMode({ direct })` lets the model call the chosen tools directly, next to the code tool. `direct` is `"all"`, names of tools and namespaces, or a function. The model makes a single call directly and writes code for the rest. A direct call passes the same policy, is recorded in the same journal, can wait for a person and resume, and starts no sandbox.

  Every adapter has a function that returns the code tool with the direct tools: `aiSdkTools`, `anthropicTools`, `openaiTools`, `openaiAgentsTools`, `langchainTools`. `mcpServer` lists them without a change.

  Breaking for adapters of your own: `runToEnd` and `startCall` take the model's input instead of a script, so pass `{ code: script }`. `CodeTool` has `run` and `direct`. The adapter conformance suite needs `toolNames` and `callTool` from your adapter. An input without code now fails with `The input needs a "code" string.` in every adapter.

- [#14](https://github.com/S1mpler/lockgate/pull/14) [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1) Thanks [@S1mpler](https://github.com/S1mpler)! - Dry runs and approved plans: `code.plan({ code })` runs the reads, simulates the writes with the tool's new optional `simulate` (or gives the script `null`), and returns a `Plan` of every change the script would make. Show it to a person, then `code.execute({ code }, { approvedPlan })` makes exactly those changes, each once, without asking about each one. A call outside the plan goes through the policy as usual, and a plan never overrides a denial. `code.applyPlan(journal, answer)` answers a stored dry run, once. The journal has three new events: `tool.simulated`, `run.planned` and `plan.applied`. The OpenTelemetry listener and the CLI journal page show them.

  Plan approval in adapters: every adapter takes `approvePlan` next to `approve`. Each script the model sends is dry-run first, and `approvePlan` answers its whole plan once; `approve` still answers any call outside the plan. The MCP adapter accepts `approvePlan: "ask-client"`, which shows the plan to the person at the client. `describePlan(plan)` writes a plan as text. `runToEnd` takes `{ approve, approvePlan }` as well as an `approve` function. The adapter conformance suite checks both answers.

  Idempotency keys: every call gets `ctx.idempotencyKey`, which stays the same when a resumed run makes the call again. Pass it to APIs that drop repeated writes. The OpenAPI source does this for you: every operation that is not a read sends it as an `Idempotency-Key` header. Choose another header with `idempotencyHeader`, or turn it off with `idempotencyHeader: false`.

  Breaking for code that builds a `CallContext` by hand, such as tests: set `idempotencyKey`. A `CodeTool` of your own needs `plan` and `applyPlan` methods.

- [#15](https://github.com/S1mpler/lockgate/pull/15) [`f3dc5a8`](https://github.com/S1mpler/lockgate/commit/f3dc5a872eef918df0b47a4411e60b0e96d21d85) Thanks [@S1mpler](https://github.com/S1mpler)! - Serve an existing API to agents. The new `@forceps/lockgate-source-openapi` turns an OpenAPI 3.0 or 3.1 document into one typed tool per operation, with effects from the host, `x-lockgate-effects` or the HTTP method, and headers that can carry each user's own token. `mcpHttpHandler` serves the code tool over stateless Streamable HTTP and, with `auth`, acts as an OAuth 2.1 resource server: protected resource metadata, `401` and `403` answers with `WWW-Authenticate`, and the checked token in `context`. `requireScopes` in core lets a token's scopes decide which tools a script may call, and fails closed. `@forceps/lockgate/openapi` re-exports the new package.

- [#9](https://github.com/S1mpler/lockgate/pull/9) [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667) Thanks [@S1mpler](https://github.com/S1mpler)! - Typed host context: `codeMode<Session>({ ... })` types `ctx.context` in policy rules, the `context` of `execute` and `resume`, and the `context` function of every adapter. `Policy`, `PolicyRule`, `CodeTool`, `GateTool` and `DirectTool` take the type as a parameter that defaults to `unknown`, so existing code compiles unchanged.

  `defineTool` returns a `DefinedTool` that keeps the types of its input, output and host context, so tests can call `invoke` with type checking. It is still a `ToolDescriptor`, and the input is still validated when it runs.

  Breaking: resuming a pause that was already resumed returns a failed run, recorded in the journal, instead of throwing. A journal that cannot be resumed at all, such as one of an unknown format version, still rejects.

### Patch Changes

- [#9](https://github.com/S1mpler/lockgate/pull/9) [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667) Thanks [@S1mpler](https://github.com/S1mpler)! - `mcp()` warns after the tools load: about the tools that count as `write` because nobody declared their effect, and about names in `effects` that the server does not have. The warnings go to `onWarning`, which defaults to `console.warn`. The MCP client and server now report the package's real version instead of a hard-coded `0.1.0`.

- [#2](https://github.com/S1mpler/lockgate/pull/2) [`c3ce9a3`](https://github.com/S1mpler/lockgate/commit/c3ce9a3574baad9b5c3b9280977d3525cbc5dc8d) Thanks [@S1mpler](https://github.com/S1mpler)! - Fixes found while using lockgate as a new user would.
  - A tool without an output schema now returns `Promise<any>` in the typings. With `Promise<unknown>`, the type check rejected every script that read the result.
  - A tool whose input has no required properties can be called without an argument: `codemode.crm.listAll()`. The tool receives `{}`.
  - A resumed run answers recorded calls in the order they finished before the pause. Parallel calls that finished out of order no longer make a run fail after a person approves it.
  - A suspended run's `pending` call is now a `PendingCall` with the policy's `prompt` and `rule`, so `approve` and `WaitingCall` can show the person the question. The MCP adapter's `ask-client` shows it.
  - New limit `maxLogBytes` (default 64 KB): once the log events in the journal pass it, core stops recording console output and records one warning. A script that logs in a loop no longer fills memory and the journal. Executors that build `RunLimits` themselves must set it.
- Updated dependencies [[`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca), [`eb217be`](https://github.com/S1mpler/lockgate/commit/eb217be61aa04a8a0015db0f84a28dbf49877aad), [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667), [`f74bf1f`](https://github.com/S1mpler/lockgate/commit/f74bf1f17725df106e7fda5316afde313326af4a), [`c3ce9a3`](https://github.com/S1mpler/lockgate/commit/c3ce9a3574baad9b5c3b9280977d3525cbc5dc8d), [`71683df`](https://github.com/S1mpler/lockgate/commit/71683df8378d111acf5f7eb06240330eccbb7f42), [`f3dc5a8`](https://github.com/S1mpler/lockgate/commit/f3dc5a872eef918df0b47a4411e60b0e96d21d85), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667)]:
  - @forceps/lockgate-core@0.2.0

## 0.1.0

### Minor Changes

- [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4) Thanks [@S1mpler](https://github.com/S1mpler)! - `mcpServer()` serves the code tool to any MCP client, with optional approval through MCP elicitation. `runToEnd`, `Approve` and `FinishedRun` now live in `@forceps/lockgate-core`; `@forceps/lockgate-adapter-ai-sdk` no longer exports the two types. `lockgate/mcp-server` re-exports the new package.

### Patch Changes

- Updated dependencies [[`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76), [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf), [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4), [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab)]:
  - @forceps/lockgate-core@0.1.0
