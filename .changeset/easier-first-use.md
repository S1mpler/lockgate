---
"@forceps/lockgate": minor
"@forceps/lockgate-core": minor
"@forceps/lockgate-cli": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-langchain": minor
"@forceps/lockgate-adapter-openai-agents": minor
---

A shorter way to the first run.

- `codeTool({ tools })` in `@forceps/lockgate` is the common setup in one call: it loads the tools and defaults to the QuickJS sandbox, the TypeScript compiler and the default policy.
- `fromAiSdkTools`, `fromLangChainTools` and `fromOpenAIAgentsTools` turn the tools an agent already has into lockgate tools. A tool counts as `write` until `effects` names it. `frameworkTools` in core is the shared part for adapters.
- The console reporter and `formatJournal` print a `hint:` line under a denial because the adapter has no `approve`, and under one because no policy rule matched.
- `@forceps/lockgate` now has the `lockgate` command. `lockgate init` writes a starter module.
- `code.untypedTools` names the tools without an output schema, and `lockgate typings` lists them. `CodeTool` has this as a new required property.
