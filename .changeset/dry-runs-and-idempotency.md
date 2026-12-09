---
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
"@forceps/lockgate-otel": minor
"@forceps/lockgate-cli": minor
"@forceps/lockgate-source-openapi": minor
"@forceps/lockgate-adapter-ai-sdk": minor
"@forceps/lockgate-adapter-anthropic": minor
"@forceps/lockgate-adapter-openai": minor
"@forceps/lockgate-adapter-openai-agents": minor
"@forceps/lockgate-adapter-langchain": minor
"@forceps/lockgate-adapter-mcp": minor
"@forceps/lockgate-testkit": minor
---

Dry runs and approved plans: `code.plan({ code })` runs the reads, simulates the writes with the tool's new optional `simulate` (or gives the script `null`), and returns a `Plan` of every change the script would make. Show it to a person, then `code.execute({ code }, { approvedPlan })` makes exactly those changes, each once, without asking about each one. A call outside the plan goes through the policy as usual, and a plan never overrides a denial. `code.applyPlan(journal, answer)` answers a stored dry run, once. The journal has three new events: `tool.simulated`, `run.planned` and `plan.applied`. The OpenTelemetry listener and the CLI journal page show them.

Plan approval in adapters: every adapter takes `approvePlan` next to `approve`. Each script the model sends is dry-run first, and `approvePlan` answers its whole plan once; `approve` still answers any call outside the plan. The MCP adapter accepts `approvePlan: "ask-client"`, which shows the plan to the person at the client. `describePlan(plan)` writes a plan as text. `runToEnd` takes `{ approve, approvePlan }` as well as an `approve` function. The adapter conformance suite checks both answers.

Idempotency keys: every call gets `ctx.idempotencyKey`, which stays the same when a resumed run makes the call again. Pass it to APIs that drop repeated writes. The OpenAPI source does this for you: every operation that is not a read sends it as an `Idempotency-Key` header. Choose another header with `idempotencyHeader`, or turn it off with `idempotencyHeader: false`.

Breaking for code that builds a `CallContext` by hand, such as tests: set `idempotencyKey`. A `CodeTool` of your own needs `plan` and `applyPlan` methods.
