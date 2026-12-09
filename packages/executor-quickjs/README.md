# @forceps/lockgate-executor-quickjs

Runs model-written code in [QuickJS](https://bellard.org/quickjs/) compiled to
WebAssembly, inside your process. Starting a run costs about 2 ms.

```ts
import { codeMode, createRegistry, defaultRules } from "@forceps/lockgate-core";
import { quickjs } from "@forceps/lockgate-executor-quickjs";

const code = codeMode({ registry, rules: defaultRules(), sandbox: { executor: quickjs() } });
```

## What the script can do

- Use the JavaScript language and its built-ins.
- Call tools through `codemode`.
- Write to `console`. The output goes to the journal, not to your terminal.

It has no network, no file system, no timers, no `import` and no host objects.

## Threat model

**What it protects.**

- Every run gets a WebAssembly instance of its own, with its own memory. A script
  cannot read the host's memory, files, environment or network, and it cannot
  see another run.
- A loop, a regular expression or a wait that does not end is stopped at
  the run's `timeout`.
- Memory is capped at the run's `memory`. Endless recursion and data nested too deeply
  fail the run and leave the host running.
- The clock is frozen at the run's start and `Math.random` is seeded from the
  run id, so a resumed run repeats itself exactly.

**What it does not protect.**

- **It blocks your thread.** The script runs on the host's thread. A script that
  computes without pause makes your process unresponsive until `timeout`. If
  you run code for users you do not trust, keep `sandbox.timeout` low or run lockgate
  in a worker or a separate process.
- **It does not judge tool calls.** The sandbox only contains the script. What an
  allowed tool does with its input is the job of your rules and your tool.
- **It relies on two layers being correct.** An escape needs a bug in QuickJS
  and a bug in your runtime's WebAssembly engine. Neither has been audited for
  this project.

This executor passes the conformance suite in
[`@forceps/lockgate-testkit`](../testkit), which tests each claim above.
