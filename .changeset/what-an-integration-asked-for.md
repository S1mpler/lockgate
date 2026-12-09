---
"@forceps/lockgate-core": minor
"@forceps/lockgate-compiler": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": patch
"@forceps/lockgate-adapter-langchain": patch
"@forceps/lockgate-adapter-mcp": patch
"@forceps/lockgate-adapter-openai": patch
"@forceps/lockgate-adapter-openai-agents": patch
"@forceps/lockgate-testkit": patch
"@forceps/lockgate": minor
---

What an integration asked for. See [decision 0035](https://github.com/S1mpler/lockgate/blob/main/docs/decisions/0035-what-an-integration-asked-for.md).

- **A type check made for scripts.** `typescript()` no longer rejects a string from a variable where a tool wants one of a few values, or a parameter without a type. `typescript({ strictness: "strict" })` is the old check, now with hints on those two errors.
- **Results for the UI.** A tool's `toModel` says what the model reads of a direct call, and the host keeps the whole output. `limits.maxDirectOutputBytes` limits direct calls on its own. `codeMode({ artifacts })` gives scripts `codemode.show.<name>(value)`, and a completed run lists what it showed in `artifacts`.
- **A smaller prompt.** Object types that repeat are declared once. `inputsDefinedBy` points at a definition the model already has. `nullableAsOptional` lets a script leave out properties that may be `null`.
- **AI SDK.** `ai@6` and `ai@7`. `fromAiSdkTools` takes a function from the host context to the tools. `tools.code` is typed. `output: runDetails` gives a UI the tools a script called and what it showed. `strict` is passed on. `toolsCalledIn(journal)` and `withJsonSchema(schema, jsonSchema)`, for Zod 3, are new in core.
- **Deployment.** The compiler reads no TypeScript file from disk. `@forceps/lockgate/next` has the lists for `next.config`. `terminalApprove` loads the command line only when called. `codeTool` warns about tools without an output schema.

Changes to check when you upgrade: a completed `CodeResult` always has `artifacts`; `RunLimits` has `maxDirectOutputBytes` and `ApiDescription` has `artifacts`, for an executor or a `describe` of your own; `aiSdkTools` returns `AiSdkTools` in place of a plain record.
