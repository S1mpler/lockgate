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

A fake executor for unit tests is planned and not built yet.
