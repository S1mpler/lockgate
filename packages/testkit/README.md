# @forceps/lockgate-testkit

The tests an executor or an adapter must pass. Use them to check one of your
own.

## Conformance tests for an executor

The tests an executor must pass before lockgate calls it a sandbox:

```ts
import { describeExecutorConformance } from "@forceps/lockgate-testkit";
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

## Conformance tests for an adapter

An adapter gives the `code` tool to one framework. Use the suite to check an
adapter of your own. You tell it how to drive your adapter, and it reports what
the model receives in a form all frameworks share:

```ts
import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { myFrameworkTool } from "./my-framework-tool.js";

describeAdapterConformance((code, options) => {
  const tool = myFrameworkTool(code, options);
  return {
    description: tool.description,
    inputSchema: tool.schema,
    async call(script, { signal } = {}) {
      const result = await tool.run({ code: script }, { signal });
      return result.failed
        ? { kind: "error", message: result.text }
        : { kind: "value", value: JSON.parse(result.text) };
    },
  };
});
```

The suite builds the code tool and the host options (`approve`, `context`,
`onRun`) and passes them to you. It checks that the adapter:

- shows the model lockgate's prompt and input schema, unchanged;
- gives the model the script's value for a completed run;
- gives the model an error with the message, the line and the code for a failed run;
- asks the host's `approve` about a tool call that needs a person, runs the tool
  once when allowed, and denies it when the host gave no `approve`;
- passes the host context to the tools, hands every finished run to `onRun`, and
  stops the run when the framework aborts the call.

Return a `close` function too if your driver opens a client or a server.

## A fake executor for your own unit tests

`fakeExecutor()` runs scripts in the test's own process. It starts instantly and
needs no WebAssembly, so it suits unit tests of your tools and your rules:

```ts
import { codeMode, createRegistry, defaultRules } from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";

const code = codeMode({
  registry: await createRegistry([refundOrder]),
  rules: [...myRules, ...defaultRules()],
  sandbox: { executor: fakeExecutor() },
});

const result = await code.execute({ code: `return await codemode.orders.refund({ id: "42" });` });
expect(result.status).toBe("suspended");
```

It has **no isolation**: a script can reach everything the test can. Never use
it for code a model wrote. Every journal it produces says `isolation: "none"`.

It differs from a real executor in three more ways: it does not limit memory, it
cannot stop a script that never awaits, and it leaves the clock and
`Math.random` as they are.
