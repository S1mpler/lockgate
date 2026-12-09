---
"@forceps/lockgate-cli": minor
"@forceps/lockgate-otel": minor
---

Two new packages. `@forceps/lockgate-cli` adds `lockgate typings` (the prompt and `.d.ts` the model sees, with their size), `lockgate run` (a script against your tools and policy, without a model) and `lockgate journal` (a stored journal as text or as a self-contained HTML timeline). `@forceps/lockgate-otel` adds `otelListener()`, which sends each run to OpenTelemetry as a run span with a child span per tool call and the policy's decision.
