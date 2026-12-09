---

"@lockgate/core": minor
"@lockgate/adapter-anthropic": minor
"@lockgate/adapter-openai": minor
"@lockgate/adapter-ai-sdk": minor
"lockgate": minor
---

Approval across requests. `startCall` and `resumeCall` in core stop a run at the tool call that needs a person and continue it later from a `WaitingCall`, which is plain JSON. The Anthropic and OpenAI adapters add `start` and `resume`; the AI SDK adapter adds `aiSdkWaitingTool`.
