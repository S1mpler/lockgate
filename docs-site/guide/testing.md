# Testing

`@forceps/lockgate-testkit` has a fast executor for unit tests and the
conformance suites every executor and adapter in this repository passes. The
suites run in [Vitest](https://vitest.dev).

```sh
npm install --save-dev @forceps/lockgate-testkit vitest
```

## Unit tests of your tools and policy

`fakeExecutor()` runs scripts in the test's own process. It starts instantly and
needs no WebAssembly:

```ts
import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { expect, test } from "vitest";

test("refunds wait for a human", async () => {
  const code = codeMode({
    registry: await createRegistry([refundOrder]),
    executor: fakeExecutor(),
    policy: [...myRules, ...defaultPolicy()],
  });

  const result = await code.execute({ code: `return await codemode.orders.refund({ id: "42" });` });

  expect(result.status).toBe("suspended");
});
```

To test the policy alone, without running a script, use
[`checkPolicy`](/guide/policies#test-a-policy).

To try a script against your real tools from the terminal, use
[the CLI](/packages/cli): `npx lockgate run lockgate.config.ts script.ts`.

::: danger Not a sandbox
`fakeExecutor` has no isolation: a script can reach everything the test can.
Never use it for code a model wrote.
:::

## An executor of your own

```ts
import { describeExecutorConformance } from "@forceps/lockgate-testkit";
import { myExecutor } from "./my-executor.js";

describeExecutorConformance(() => myExecutor());
```

The suite checks that the executor exposes no host globals and no imports,
shares nothing between runs, stops endless loops and memory hogs, keeps working
afterwards, and makes runs replayable.

## An adapter of your own

```ts
import { describeAdapterConformance } from "@forceps/lockgate-testkit";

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

The suite proves the adapter keeps the [contract](/guide/adapters) every adapter
shares. See the [package page](/packages/testkit) for details.
