# @forceps/lockgate-adapter-openai

## 0.1.0

### Minor Changes

- [`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76) Thanks [@S1mpler](https://github.com/S1mpler)! - Approval across requests. `startCall` and `resumeCall` in core stop a run at the tool call that needs a person and continue it later from a `WaitingCall`, which is plain JSON. The Anthropic and OpenAI adapters add `start` and `resume`; the AI SDK adapter adds `aiSdkWaitingTool`.

- [`08a877c`](https://github.com/S1mpler/lockgate/commit/08a877c12156b96b52b4a92cb6c3f9867556929e) Thanks [@S1mpler](https://github.com/S1mpler)! - `openaiTool()` gives the code tool to the OpenAI SDK, with a definition and a `handle` function for the Responses API and for Chat Completions. `lockgate/openai` re-exports it.

### Patch Changes

- Updated dependencies [[`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76), [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf), [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4), [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab)]:
  - @forceps/lockgate-core@0.1.0
