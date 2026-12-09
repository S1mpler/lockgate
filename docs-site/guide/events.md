# Events and the journal

Everything that happens in a run is an event: the code, each tool call, each
policy decision, console output and the result. The events of one run form its
**journal**. A behavior the journal cannot show does not exist in lockgate.

## Watching runs live

`watch` receives every event of every run as it happens. It takes one
listener, or a list of them:

```ts
import { codeTool, consoleReporter } from "@forceps/lockgate";

const code = await codeTool({
  tools,
  watch: [(event) => telemetry.record(event), consoleReporter()],
});
```

Each listener gets every event, in the order of the list.

During development, `consoleReporter()` prints each step:

```text
[lockgate 3f9c1a7e] run started on quickjs (isolation: wasm)
[lockgate 3f9c1a7e]   call crm.listCustomers({"tier":"all"})
[lockgate 3f9c1a7e]     policy: allow [allow-read]
[lockgate 3f9c1a7e]   done crm.listCustomers in 12 ms: ["acme","globex"]
[lockgate 3f9c1a7e] run completed: 2
```

::: warning
`consoleReporter` prints tool inputs and outputs, shortened to 120 characters.
Do not use it where logs must stay free of user data. `consoleReporter({ write })`
sends the lines somewhere else.
:::

## Event types

Every event has a `runId`, a sequence number `seq` and a timestamp `at`.

| Type               | When                                                   |
| ------------------ | ------------------------------------------------------ |
| `run.started`      | A run starts. Holds the code and the executor.         |
| `compile.rejected` | The script did not compile. Holds the diagnostics.     |
| `tool.requested`   | The script called a tool. Holds the tool and input.    |
| `policy.decided`   | A rule decided about a call. Holds the verdict.        |
| `quota.charged`    | A limit counted the call. Holds the units and the use. |
| `quota.exceeded`   | A limit refused the call. The tool did not run.        |
| `tool.completed`   | The tool returned. Holds the output and the duration.  |
| `tool.failed`      | The tool threw. Holds the message and the duration.    |
| `tool.simulated`   | A dry run simulated a write. Holds the output.         |
| `sandbox.log`      | The script wrote to `console`.                         |
| `run.suspended`    | A call waits for a human.                              |
| `run.resumed`      | A human answered, and the run continues.               |
| `run.completed`    | The run finished with a value.                         |
| `run.planned`      | A dry run finished. Holds the value and the plan.      |
| `plan.applied`     | A run started with an approved plan. Names the plan.   |
| `run.failed`       | The run failed: compile, runtime, denial or limit.     |

See [`RunEventBody`](/api/@forceps/lockgate-core/type-aliases/RunEventBody) for
the exact shapes.

## The journal of a finished run

Every `CodeResult` carries its `journal`. Adapters hand every finished run to
`onRun`:

```ts
aiSdkTools(code, { onRun: (run) => auditLog.write(run.journal) });
```

A [direct call](/guide/direct-tools) has a journal of the same format, with the
executor `direct`. A call of `searchTools` in [search mode](/guide/search-mode)
appears as a tool call like any other.

The journal is plain JSON with a `formatVersion`. lockgate refuses to resume a
journal with an unknown version.

## Reading a stored journal

`formatJournal(journal)` returns the lines `consoleReporter` would have printed
while the run happened. From the terminal, [the CLI](/packages/cli) prints a
saved journal or writes it as a timeline page:

```sh
npx lockgate journal run.json
npx lockgate journal run.json --html run.html
```

## OpenTelemetry

[`@forceps/lockgate-otel`](/packages/otel) turns the events into a trace: a span
for the run and a child span for each tool call, with the policy's verdict and
rule. Pass it in `watch`:

```ts
import { otel } from "@forceps/lockgate-otel";

codeTool({ tools, watch: [otel(), consoleReporter()] });
```

## What the journal never holds

The host `context` you pass to `execute`, the trace context and the abort signal
stay out of the journal and out of the sandbox. Credentials of MCP servers stay
in your process.
