# 0010. Runtime-neutral core, one wire protocol, enforced boundaries

Status: accepted
Date: 2026-12-09

## Context

The package rules in [0002](0002-monorepo-with-small-packages.md) were written
down but not checked. Core had Node types available. The bridge was a function
that returned `unknown`, which works in-process but says nothing to a subprocess
or a remote sandbox.

## Decision

- Core uses no Node built-in and no Node global. It runs on Node, Bun, Deno and
  Workers. Biome enforces this for `packages/core`.
- Biome also enforces the import rules: core imports no lockgate package; every
  other package imports only core; `lockgate` is exempt.
- The bridge is a JSON protocol defined in core (`BridgeRequest`,
  `BridgeResponse`). Values that cross it are JSON.
- Every run takes an `AbortSignal`.
- `@forceps/lockgate-testkit` holds the conformance tests every executor must pass and a
  fake executor for unit tests.
- CI runs `publint` and `attw` on every built package.

## Consequences

- Tools cannot return values that are not JSON (dates, binary data, class
  instances) to a script. Sources must convert them.
- A rule that tooling enforces cannot drift from the docs.
