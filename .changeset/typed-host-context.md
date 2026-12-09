---
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": minor
"@forceps/lockgate-adapter-openai": minor
"@forceps/lockgate-adapter-openai-agents": minor
"@forceps/lockgate-adapter-langchain": minor
"@forceps/lockgate-adapter-mcp": minor
---

Typed host context: `codeMode<Session>({ ... })` types `ctx.context` in policy rules, the `context` of `execute` and `resume`, and the `context` function of every adapter. `Policy`, `PolicyRule`, `CodeTool`, `GateTool` and `DirectTool` take the type as a parameter that defaults to `unknown`, so existing code compiles unchanged.

`defineTool` returns a `DefinedTool` that keeps the types of its input, output and host context, so tests can call `invoke` with type checking. It is still a `ToolDescriptor`, and the input is still validated when it runs.

Breaking: resuming a pause that was already resumed returns a failed run, recorded in the journal, instead of throwing. A journal that cannot be resumed at all, such as one of an unknown format version, still rejects.
