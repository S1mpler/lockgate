---
"@forceps/lockgate": minor
"@forceps/lockgate-core": minor
"@forceps/lockgate-cli": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": minor
"@forceps/lockgate-adapter-openai": minor
"@forceps/lockgate-adapter-openai-agents": minor
"@forceps/lockgate-adapter-langchain": minor
---

Easier after the first run.

- `terminalApprove()` in `@forceps/lockgate` and `@forceps/lockgate-cli` is an `approve` for development: it asks at the terminal, one question at a time.
- `lockgate init --adapter <name>` also writes `lockgate.agent.ts`, an agent that gives the code tool to a model. The adapters are `ai-sdk`, `anthropic`, `openai`, `openai-agents`, `langchain` and `mcp-server`. The starter tools now include one that writes.
- When the CLI cannot import a TypeScript module, it says which Node loads TypeScript and how to use a loader.
- `code.close()` closes every tool source the code tool loaded, such as the connection to an MCP server. `ToolSource` may have `close`, and `ToolRegistry` has it. `CodeTool` and `ToolRegistry` have `close` as a new required method. The CLI closes the code tool after `typings` and `run`.
- **Breaking:** `aiSdkTool`, `anthropicTool`, `openaiTool`, `openaiAgentsTool` and `langchainTool` are removed, with the types `AnthropicTool` and `OpenAITool`. Use `aiSdkTools`, `anthropicTools`, `openaiTools`, `openaiAgentsTools` and `langchainTools`: they return the code tool and the direct tools, with and without `direct`. `tools: { code: aiSdkTool(code) }` becomes `tools: aiSdkTools(code)`. With the Anthropic and OpenAI SDKs, `definition` becomes `definitions`, and `handle` and `start` take the call with the tool's name, as the model sent it.
