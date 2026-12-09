# @forceps/lockgate-cli

## 0.2.0

### Minor Changes

- [#9](https://github.com/S1mpler/lockgate/pull/9) [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667) Thanks [@S1mpler](https://github.com/S1mpler)! - Two new packages. `@forceps/lockgate-cli` adds `lockgate typings` (the prompt and `.d.ts` the model sees, with their size), `lockgate run` (a script against your tools and policy, without a model) and `lockgate journal` (a stored journal as text or as a self-contained HTML timeline). `@forceps/lockgate-otel` adds `otelListener()`, which sends each run to OpenTelemetry as a run span with a child span per tool call and the policy's decision.

- [#13](https://github.com/S1mpler/lockgate/pull/13) [`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca) Thanks [@S1mpler](https://github.com/S1mpler)! - Data-flow rules. A tool labels its output with `labels`, such as `["untrusted"]`, and `mcp(server, { labels })` labels every tool of a server. Once a run has read labeled data, every later call carries the label in `call.labelsSeen`, and `allow`, `deny` and `ask` take `after` to answer only then: `deny("email.send", { after: "untrusted" })`. A run takes `labels` for data the model saw before it, and `labelsOf(journal)` returns the labels a run read, to carry into the next run. The journal records the labels and is now format version 2; version 1 journals still read.

- [#14](https://github.com/S1mpler/lockgate/pull/14) [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1) Thanks [@S1mpler](https://github.com/S1mpler)! - Dry runs and approved plans: `code.plan({ code })` runs the reads, simulates the writes with the tool's new optional `simulate` (or gives the script `null`), and returns a `Plan` of every change the script would make. Show it to a person, then `code.execute({ code }, { approvedPlan })` makes exactly those changes, each once, without asking about each one. A call outside the plan goes through the policy as usual, and a plan never overrides a denial. `code.applyPlan(journal, answer)` answers a stored dry run, once. The journal has three new events: `tool.simulated`, `run.planned` and `plan.applied`. The OpenTelemetry listener and the CLI journal page show them.

  Plan approval in adapters: every adapter takes `approvePlan` next to `approve`. Each script the model sends is dry-run first, and `approvePlan` answers its whole plan once; `approve` still answers any call outside the plan. The MCP adapter accepts `approvePlan: "ask-client"`, which shows the plan to the person at the client. `describePlan(plan)` writes a plan as text. `runToEnd` takes `{ approve, approvePlan }` as well as an `approve` function. The adapter conformance suite checks both answers.

  Idempotency keys: every call gets `ctx.idempotencyKey`, which stays the same when a resumed run makes the call again. Pass it to APIs that drop repeated writes. The OpenAPI source does this for you: every operation that is not a read sends it as an `Idempotency-Key` header. Choose another header with `idempotencyHeader`, or turn it off with `idempotencyHeader: false`.

  Breaking for code that builds a `CallContext` by hand, such as tests: set `idempotencyKey`. A `CodeTool` of your own needs `plan` and `applyPlan` methods.

### Patch Changes

- Updated dependencies [[`327046a`](https://github.com/S1mpler/lockgate/commit/327046ade8f43058647572572e38e7e60d77b3ca), [`eb217be`](https://github.com/S1mpler/lockgate/commit/eb217be61aa04a8a0015db0f84a28dbf49877aad), [`9524be1`](https://github.com/S1mpler/lockgate/commit/9524be1a1f043d412dcda2c9c9016231f4897fc1), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667), [`f74bf1f`](https://github.com/S1mpler/lockgate/commit/f74bf1f17725df106e7fda5316afde313326af4a), [`c3ce9a3`](https://github.com/S1mpler/lockgate/commit/c3ce9a3574baad9b5c3b9280977d3525cbc5dc8d), [`71683df`](https://github.com/S1mpler/lockgate/commit/71683df8378d111acf5f7eb06240330eccbb7f42), [`f3dc5a8`](https://github.com/S1mpler/lockgate/commit/f3dc5a872eef918df0b47a4411e60b0e96d21d85), [`c5bd4c5`](https://github.com/S1mpler/lockgate/commit/c5bd4c566e3401798c9c96b5116d75cb76a74667)]:
  - @forceps/lockgate-core@0.2.0
