# @lockgate/testkit

The tests an executor must pass before lockgate calls it a sandbox. Use it to
check an executor of your own:

```ts
import { describeExecutorConformance } from "@lockgate/testkit";
import { myExecutor } from "./my-executor.js";

describeExecutorConformance(() => myExecutor());
```

The suite runs in [Vitest](https://vitest.dev). It checks that the executor:

- returns results and errors in the agreed form, with the failing line;
- sends tool calls over the bridge as JSON, in parallel, and stops on suspend;
- exposes no host globals, no imports, and shares nothing between runs;
- stops endless loops, endless regular expressions, endless waits, and scripts
  that take too much memory or nest too deeply, and keeps working afterwards;
- freezes the clock and seeds `Math.random`, so a run can be replayed;
- forwards console output to the host.

`runScript(executor, script, options)` runs one script against an executor
without core, for tests of your own.

## A fake executor for your own unit tests

`fakeExecutor()` runs scripts in the test's own process. It starts instantly and
needs no WebAssembly, so it suits unit tests of your tools and your policy:

```ts
import { codeMode, createRegistry, defaultPolicy } from "@lockgate/core";
import { fakeExecutor } from "@lockgate/testkit";

const code = codeMode({
  registry: await createRegistry([refundOrder]),
  executor: fakeExecutor(),
  policy: [...myRules, ...defaultPolicy()],
});

const result = await code.execute({ code: `return await codemode.orders.refund({ id: "42" });` });
expect(result.status).toBe("suspended");
```

It has **no isolation**: a script can reach everything the test can. Never use
it for code a model wrote. Every journal it produces says `isolation: "none"`.

It differs from a real executor in three more ways: it does not limit memory, it
cannot stop a script that never awaits, and it leaves the clock and
`Math.random` as they are.
