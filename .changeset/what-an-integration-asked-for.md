---
"@forceps/lockgate-core": minor
"@forceps/lockgate-compiler": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": patch
"@forceps/lockgate-adapter-langchain": minor
"@forceps/lockgate-adapter-mcp": patch
"@forceps/lockgate-adapter-openai": patch
"@forceps/lockgate-adapter-openai-agents": minor
"@forceps/lockgate-source-mcp": minor
"@forceps/lockgate-source-openapi": minor
"@forceps/lockgate-otel": minor
"@forceps/lockgate-cli": minor
"@forceps/lockgate-testkit": patch
"@forceps/lockgate": minor
---

A new shape for the API, and what an integration asked for. See decisions [0035](https://github.com/S1mpler/lockgate/blob/main/docs/decisions/0035-what-an-integration-asked-for.md) and [0036](https://github.com/S1mpler/lockgate/blob/main/docs/decisions/0036-an-api-that-reads-without-the-docs.md).

**`codeTool` has one key per question.** Every host changes its call:

| Before | Now |
| ------ | --- |
| `policy`, `defaultPolicy()` | `rules`, `defaultRules()` |
| `quotas`, `quotaStore` | `limit(tools, { per, max, every })` in `rules`, `store: { limits }` |
| `executor`, `limits: { timeoutMs, memoryMb, maxOutputBytes, … }` | `sandbox: { executor, timeout: "20s", memory: "64mb", maxOutput: "64kb", … }` |
| `compiler: typescript(…)` on `codeTool` | `check: "script" \| "strict" \| "off"`, or a compiler |
| `api: "search"`, `describe` | `prompt: { discovery: "search", describe }` |
| `resumes` | `store: { resumes }` |
| `onEvent`, `otelListener()` | `watch: [otel(), consoleReporter()]` |
| `direct: [...]` on the code tool | `direct: true` on a tool, `direct: true \| [names]` on a source |
| `effects: { name: "read" }` on `fromAiSdkTools`, `fromLangChainTools`, `fromOpenAIAgentsTools` | `reads: [names]`, `destructive: [names]` |

**New.**

- **A type check made for scripts.** The default no longer rejects a string from a variable where a tool wants one of a few values, or a parameter without a type. `check: "strict"` is the old check, with hints on those two errors.
- **Results for the UI.** A tool's `forModel` says what the model reads of a direct call, and the host keeps the whole output. `sandbox.maxDirectOutput` limits direct calls on its own. `show: { table }` gives scripts `codemode.show.table(value)`, and a completed run lists what it showed in `artifacts`.
- **A smaller prompt.** Object types that repeat are declared once. `alsoKnownAs` on a tool points at a definition the model already has. `nullMeansUnused` lets a script leave out properties that may be `null`.
- **AI SDK.** `ai@6` and `ai@7`. `fromAiSdkTools` takes a function from the host context to the tools. `tools.code` is typed. `output: runDetails` gives a UI the tools a script called and what it showed. `strict` is passed on. `toolsCalledIn(journal)` and `withJsonSchema(schema, jsonSchema)`, for Zod 3, are new in core.
- **Deployment.** The compiler reads no TypeScript file from disk. `@forceps/lockgate/next` has the lists for `next.config`. `terminalApprove` loads the command line only when called. `codeTool` warns about tools without an output schema.

An executor of your own is not affected: `Executor` and `RunLimits` keep their shape, with the new `maxDirectOutputBytes`. A completed `CodeResult` always has `artifacts`, and `aiSdkTools` returns `AiSdkTools` in place of a plain record.
