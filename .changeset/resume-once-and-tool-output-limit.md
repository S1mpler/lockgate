---
"@forceps/lockgate-core": minor
"@forceps/lockgate-testkit": minor
"@forceps/lockgate": minor
---

Each pause resumes once, and tool output has a limit.

- `resume` claims the pause in a `ResumeLedger` first and refuses a second resume of the same waiting call, so an approved tool no longer runs twice when an approval is sent twice. The default ledger covers every code tool in the process. With several processes, pass `codeMode({ resumes })` backed by a shared store.
- New limit `maxToolOutputBytes` (default 1 MB): a larger tool output fails the call with a message that says the tool ran, and stays out of the journal. Executors that build `RunLimits` themselves must set it.
