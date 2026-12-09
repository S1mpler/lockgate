# @forceps/lockgate-otel

Sends every lockgate run to OpenTelemetry as a trace: one span for the run, a
child span for each tool call, and the policy's decision on each call.

```sh
npm install @forceps/lockgate-otel @opentelemetry/api
```

```ts
import { codeMode } from "@forceps/lockgate";
import { otelListener } from "@forceps/lockgate-otel";

const code = codeMode({ registry, executor, policy, onEvent: otelListener() });
```

It uses the tracer named `lockgate` of your global tracer provider, or the one you
pass as `tracer`. The run span's parent is the span active when the run starts,
so a run shows up inside the request that started it.

## Spans

| Span                   | Attributes                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `lockgate.run`         | `lockgate.run_id`, `lockgate.executor`, `lockgate.isolation`, `lockgate.status`          |
| `lockgate.tool <name>` | `lockgate.tool`, `lockgate.call_id`, `lockgate.policy.verdict`, `lockgate.policy.rule`   |

Span times come from the journal's events, so they match the journal.

- A denied call, a failed tool and a failed run have the status `ERROR` with the reason.
- `console.log` and the other sandbox logs are events on the run span.
- A run that waits for a human ends its span with `lockgate.status: suspended`.
  The resumed run gets a new `lockgate.run` span with `lockgate.resumed: true`.

## Values

Tool inputs, tool outputs and the run's value often hold user data, so they are
not recorded. Pass `recordValues: true` to add them as `lockgate.input`,
`lockgate.output` and `lockgate.value`.

## With another listener

`onEvent` takes one function. To print runs as well, call both:

```ts
const otel = otelListener();
const console = consoleReporter();

codeMode({ registry, executor, policy, onEvent: (event) => (otel(event), console(event)) });
```
