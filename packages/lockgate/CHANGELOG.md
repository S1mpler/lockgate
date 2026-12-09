# lockgate

## 0.1.0

### Minor Changes

- [`ce3a85f`](https://github.com/S1mpler/lockgate/commit/ce3a85f58484b0816e2910ad2dfc18f1dae1e27c) Thanks [@S1mpler](https://github.com/S1mpler)! - `anthropicTool()` gives the code tool to the Anthropic SDK: a tool definition and a `handle` function for a loop of your own, and a runnable tool for the SDK's tool runner. `lockgate/anthropic` re-exports it.

- [`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76) Thanks [@S1mpler](https://github.com/S1mpler)! - Approval across requests. `startCall` and `resumeCall` in core stop a run at the tool call that needs a person and continue it later from a `WaitingCall`, which is plain JSON. The Anthropic and OpenAI adapters add `start` and `resume`; the AI SDK adapter adds `aiSdkWaitingTool`.

- [`d1fb5e0`](https://github.com/S1mpler/lockgate/commit/d1fb5e07d539a63246310cbc678f919e70fb0aa9) Thanks [@S1mpler](https://github.com/S1mpler)! - `langchainTool()` gives the code tool to LangChain.js and LangGraph as a structured tool. `lockgate/langchain` re-exports it.

- [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4) Thanks [@S1mpler](https://github.com/S1mpler)! - `mcpServer()` serves the code tool to any MCP client, with optional approval through MCP elicitation. `runToEnd`, `Approve` and `FinishedRun` now live in `@forceps/lockgate-core`; `@forceps/lockgate-adapter-ai-sdk` no longer exports the two types. `lockgate/mcp-server` re-exports the new package.

- [`08a877c`](https://github.com/S1mpler/lockgate/commit/08a877c12156b96b52b4a92cb6c3f9867556929e) Thanks [@S1mpler](https://github.com/S1mpler)! - `openaiTool()` gives the code tool to the OpenAI SDK, with a definition and a `handle` function for the Responses API and for Chat Completions. `lockgate/openai` re-exports it.

- [`561aafe`](https://github.com/S1mpler/lockgate/commit/561aafe7683fac709f20084238098ab0b07f5d56) Thanks [@S1mpler](https://github.com/S1mpler)! - `openaiAgentsTool()` gives the code tool to an agent of the OpenAI Agents SDK. `lockgate/openai-agents` re-exports it.

- [`d4b25c7`](https://github.com/S1mpler/lockgate/commit/d4b25c7da07e1e621948027b67de7c530528a84c) Thanks [@S1mpler](https://github.com/S1mpler)! - `typescript()` checks a script against the tool types and removes its types without moving a line. `codeMode` from `lockgate` uses it by default.

### Patch Changes

- Updated dependencies [[`7ef1f68`](https://github.com/S1mpler/lockgate/commit/7ef1f68484a7e68d9fbc2b8e70e88451d6a8b68a), [`ce3a85f`](https://github.com/S1mpler/lockgate/commit/ce3a85f58484b0816e2910ad2dfc18f1dae1e27c), [`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76), [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf), [`d1fb5e0`](https://github.com/S1mpler/lockgate/commit/d1fb5e07d539a63246310cbc678f919e70fb0aa9), [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4), [`ac42647`](https://github.com/S1mpler/lockgate/commit/ac42647ce1218fd5a40cf9b801706bbc8ad53276), [`08a877c`](https://github.com/S1mpler/lockgate/commit/08a877c12156b96b52b4a92cb6c3f9867556929e), [`561aafe`](https://github.com/S1mpler/lockgate/commit/561aafe7683fac709f20084238098ab0b07f5d56), [`480d19e`](https://github.com/S1mpler/lockgate/commit/480d19edd1a0601093288b62c8fb55ee2ffd2ed9), [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab), [`d4b25c7`](https://github.com/S1mpler/lockgate/commit/d4b25c7da07e1e621948027b67de7c530528a84c)]:
  - @forceps/lockgate-adapter-ai-sdk@0.1.0
  - @forceps/lockgate-adapter-anthropic@0.1.0
  - @forceps/lockgate-core@0.1.0
  - @forceps/lockgate-adapter-openai@0.1.0
  - @forceps/lockgate-adapter-langchain@0.1.0
  - @forceps/lockgate-adapter-mcp@0.1.0
  - @forceps/lockgate-source-mcp@0.1.0
  - @forceps/lockgate-adapter-openai-agents@0.1.0
  - @forceps/lockgate-executor-quickjs@0.1.0
  - @forceps/lockgate-compiler@0.1.0
