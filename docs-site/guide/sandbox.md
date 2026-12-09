# Sandbox and limits

The executor is the security boundary. It runs the model's script with no
network, no file system and no host objects. The only way out is a
`codemode.*` call, and each one goes through your [rules](/guide/policies).

## The QuickJS executor

```ts
import { quickjs } from "@forceps/lockgate/quickjs";

const code = await codeTool({ tools, sandbox: { executor: quickjs() } });
```

It is the default of `codeTool`, so you can leave `sandbox.executor` out.

It runs [QuickJS](https://bellard.org/quickjs/) compiled to WebAssembly in your
process. A run starts in about 2 ms. Every run gets its own WebAssembly
instance.

A script can:

- use the JavaScript language and its built-ins;
- call tools through `codemode`;
- write to `console`. The output goes to the journal, not to your terminal.

It has no `fetch`, no timers, no `import` and no `process`.

::: warning It runs on your thread
A script that computes without pause blocks your process until the timeout. If
you run code for users you do not trust, keep `timeout` low or run lockgate in
a worker. Read the full [threat model](/packages/executor-quickjs#threat-model).
:::

## Limits

Every run has limits. Pass the ones you want to change in `sandbox`:

```ts
codeTool({ tools, sandbox: { timeout: "10s", maxToolCalls: 20 } });
```

| Limit             | Default     | What it stops                                      |
| ----------------- | ----------- | -------------------------------------------------- |
| `timeout`         | `"30s"`     | Endless loops, regular expressions and waits       |
| `memory`          | `"64mb"`    | Scripts that use too much memory or nest too deep  |
| `maxToolCalls`    | 100         | Scripts that call tools without end                |
| `maxOutput`       | `"64kb"`    | A return value too large for the model's context   |
| `maxDirectOutput` | `maxOutput` | The same, for a [direct call](/guide/direct-tools) |
| `maxLogs`         | `"64kb"`    | Console output kept in the journal                 |
| `maxToolOutput`   | `"1mb"`     | A tool result too large to bring into the sandbox  |

A time is a number with a unit, `"500ms"`, `"20s"`, `"5m"`, `"1h"` or `"1d"`, or
a number of milliseconds. A size is a number with a unit, `"512b"`, `"64kb"`,
`"64mb"` or `"1gb"`, or a number of bytes. A kilobyte is 1024 bytes. A text
that is neither is an error when the code tool is created.

A run that hits a limit fails with an error that says which limit and where. The
model can read it and write a better script.

`timeout` is wall-clock time for the whole run: the script and every tool
call it waits for. A slow tool counts against it, and the run stops at the
limit even in the middle of a tool call, whose abort signal fires. A run that
waits for a person stops the clock: when it resumes, it has `timeout` again.
What a script [shows the user](/guide/artifacts) does not count toward
`maxOutput`.

## TypeScript or JavaScript

With `codeTool`, the model writes TypeScript. The
[compiler](/packages/compiler) checks the script against your tools' types
before the sandbox starts, so a wrong field name costs one cheap round trip:

```text
The code did not compile:
line 2: Property 'amont' does not exist on type '{ amount: number; status: "open" | "paid"; }'. Did you mean 'amount'?
```

The check is made for scripts a model writes in one go. Two things that
`strict` TypeScript rejects are accepted, because the tool validates its input
when the call runs anyway:

- a value from a variable where the tool wants one of a few strings, such as
  `areas.map((area) => codemode.fleet.search({ area }))`;
- a parameter or an empty array without a type, such as `const totals = []`.

Wrong tool names, wrong property names and wrong types are still errors. For
the check an application's own code gets, set `check`:

```ts
codeTool({ tools, check: "strict" });
```

| `check`      | What happens to the model's script                               |
| ------------ | ---------------------------------------------------------------- |
| `"script"`   | The default: the check described above                           |
| `"strict"`   | TypeScript's strict mode, with the inputs exactly as the schemas |
| `"off"`      | The types are removed and not checked                            |
| a `Compiler` | Your own, or `plainJavaScript()`                                 |

In `"strict"`, the two errors above come with a hint that says what to change.

To ask the model for JavaScript, pass `plainJavaScript()`:

```ts
import { plainJavaScript } from "@forceps/lockgate";

codeTool({ tools, check: plainJavaScript() });
```

`codeMode` takes a compiler in place of `check`, as `compiler`. With
`@forceps/lockgate-core` alone its default is `plainJavaScript()`.

## Your own executor

`Executor` is an interface in core. To use another sandbox, such as a container,
a V8 isolate or a remote service, implement it and run the
[conformance suite](/guide/testing#an-executor-of-your-own) against it. The
suite proves the sandbox cannot reach the network, the file system or the host,
and that the limits hold.
