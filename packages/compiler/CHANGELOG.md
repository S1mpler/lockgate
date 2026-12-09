# @forceps/lockgate-compiler

## 0.2.0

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

## 0.1.2

### Patch Changes

- Updated dependencies [[`5f7ee67`](https://github.com/S1mpler/lockgate/commit/5f7ee6783f6b0cb466b9fae9cade0ec534cab57c), [`8170a4c`](https://github.com/S1mpler/lockgate/commit/8170a4cb409e31f955867b3fbae57c0d6ba43abe)]:
  - @forceps/lockgate-core@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca), [`eb217be`](https://github.com/S1mpler/lockgate/commit/eb217be61aa04a8a0015db0f84a28dbf49877aad), [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667), [`f74bf1f`](https://github.com/S1mpler/lockgate/commit/f74bf1f17725df106e7fda5316afde313326af4a), [`c3ce9a3`](https://github.com/S1mpler/lockgate/commit/c3ce9a3574baad9b5c3b9280977d3525cbc5dc8d), [`71683df`](https://github.com/S1mpler/lockgate/commit/71683df8378d111acf5f7eb06240330eccbb7f42), [`f3dc5a8`](https://github.com/S1mpler/lockgate/commit/f3dc5a872eef918df0b47a4411e60b0e96d21d85), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667)]:
  - @forceps/lockgate-core@0.2.0

## 0.1.0

### Minor Changes

- [`d4b25c7`](https://github.com/S1mpler/lockgate/commit/d4b25c7da07e1e621948027b67de7c530528a84c) Thanks [@S1mpler](https://github.com/S1mpler)! - `typescript()` checks a script against the tool types and removes its types without moving a line. `codeMode` from `lockgate` uses it by default.

### Patch Changes

- Updated dependencies [[`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76), [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf), [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4), [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab)]:
  - @forceps/lockgate-core@0.1.0
