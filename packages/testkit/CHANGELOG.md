# @forceps/lockgate-testkit

## 0.1.0

### Minor Changes

- [`93a917c`](https://github.com/S1mpler/lockgate/commit/93a917c55c042be7dcbd3825d9b9f3a51425a0f1) Thanks [@S1mpler](https://github.com/S1mpler)! - `describeAdapterConformance()` checks that an adapter keeps the adapter contract: prompt and schema, completed and failed runs, approvals, host context, `onRun` and abort.

- [`480d19e`](https://github.com/S1mpler/lockgate/commit/480d19edd1a0601093288b62c8fb55ee2ffd2ed9) Thanks [@S1mpler](https://github.com/S1mpler)! - `quickjs()` runs scripts in QuickJS on WebAssembly, one instance per run, with time, memory and stack limits. `describeExecutorConformance` tests any executor against the sandbox contract.

- [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab) Thanks [@S1mpler](https://github.com/S1mpler)! - `consoleReporter()` prints every step of a run for local development. `fakeExecutor()` in testkit runs scripts in the test's own process, with no isolation, for unit tests of tools and policy.

### Patch Changes

- Updated dependencies [[`2e9fac8`](https://github.com/S1mpler/lockgate/commit/2e9fac8a5dc903f6d27e2459bf734107c9422a76), [`060a1a7`](https://github.com/S1mpler/lockgate/commit/060a1a707e4794559714e45d298a64011da3c3cf), [`76d85b4`](https://github.com/S1mpler/lockgate/commit/76d85b4c16a69ec91590bc04feb91d32b4c56dc4), [`49834b3`](https://github.com/S1mpler/lockgate/commit/49834b31d29ba27bc9f9cc70e80fce5b20e396ab)]:
  - @forceps/lockgate-core@0.1.0
