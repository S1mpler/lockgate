---
"@forceps/lockgate-core": minor
"@forceps/lockgate-testkit": minor
"@forceps/lockgate-adapter-mcp": patch
"@forceps/lockgate": minor
---

Fixes found while using lockgate as a new user would.

- A tool without an output schema now returns `Promise<any>` in the typings. With `Promise<unknown>`, the type check rejected every script that read the result.
- A tool whose input has no required properties can be called without an argument: `codemode.crm.listAll()`. The tool receives `{}`.
- A resumed run answers recorded calls in the order they finished before the pause. Parallel calls that finished out of order no longer make a run fail after a person approves it.
- A suspended run's `pending` call is now a `PendingCall` with the policy's `prompt` and `rule`, so `approve` and `WaitingCall` can show the person the question. The MCP adapter's `ask-client` shows it.
- New limit `maxLogBytes` (default 64 KB): once the log events in the journal pass it, core stops recording console output and records one warning. A script that logs in a loop no longer fills memory and the journal. Executors that build `RunLimits` themselves must set it.
