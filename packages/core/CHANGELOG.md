# @forceps/lockgate-core

## 0.1.0

### Minor Changes

- [`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76) Thanks [@S1mpler](https://github.com/S1mpler)! - Approval across requests. `startCall` and `resumeCall` in core stop a run at the tool call that needs a person and continue it later from a `WaitingCall`, which is plain JSON. The Anthropic and OpenAI adapters add `start` and `resume`; the AI SDK adapter adds `aiSdkWaitingTool`.

- [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf) Thanks [@S1mpler](https://github.com/S1mpler)! - First implementation: tool descriptors, `defineTool` with Standard Schema, the registry, `.d.ts` generation, named policy rules, the event journal, and `codeMode` with suspend and resume.

- [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4) Thanks [@S1mpler](https://github.com/S1mpler)! - `mcpServer()` serves the code tool to any MCP client, with optional approval through MCP elicitation. `runToEnd`, `Approve` and `FinishedRun` now live in `@forceps/lockgate-core`; `@forceps/lockgate-adapter-ai-sdk` no longer exports the two types. `lockgate/mcp-server` re-exports the new package.

- [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab) Thanks [@S1mpler](https://github.com/S1mpler)! - `consoleReporter()` prints every step of a run for local development. `fakeExecutor()` in testkit runs scripts in the test's own process, with no isolation, for unit tests of tools and policy.
