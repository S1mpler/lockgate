---
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": minor
"@forceps/lockgate-adapter-openai": minor
"@forceps/lockgate-adapter-openai-agents": minor
"@forceps/lockgate-adapter-langchain": minor
"@forceps/lockgate-adapter-mcp": minor
"@forceps/lockgate-testkit": minor
---

Direct tools: `codeMode({ direct })` lets the model call the chosen tools directly, next to the code tool. `direct` is `"all"`, names of tools and namespaces, or a function. The model makes a single call directly and writes code for the rest. A direct call passes the same policy, is recorded in the same journal, can wait for a person and resume, and starts no sandbox.

Every adapter has a function that returns the code tool with the direct tools: `aiSdkTools`, `anthropicTools`, `openaiTools`, `openaiAgentsTools`, `langchainTools`. `mcpServer` lists them without a change.

Breaking for adapters of your own: `runToEnd` and `startCall` take the model's input instead of a script, so pass `{ code: script }`. `CodeTool` has `run` and `direct`. The adapter conformance suite needs `toolNames` and `callTool` from your adapter. An input without code now fails with `The input needs a "code" string.` in every adapter.
