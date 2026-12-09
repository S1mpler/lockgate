# 0014. The compiler: TypeScript 6 and type blanking

Status: accepted
Date: 2026-12-09

## Context

[0006](0006-compile-before-sandbox.md) left open how to remove types, and
[0012](0012-what-building-core-changed.md) requires that every statement keeps
its line. The type check needs a TypeScript compiler that runs inside the host's
process.

TypeScript 7, which this repository builds with, is a native program. Its
JavaScript API is marked unstable and talks to that program. TypeScript 6 is the
last version whose whole compiler is a JavaScript library.

## Decision

- **`@forceps/lockgate-compiler` depends on TypeScript 6** for parsing and checking. The
  repository itself still builds with TypeScript 7.
- **Types are removed with `ts-blank-space`.** It replaces each type with spaces,
  so no character moves. It works on the file the checker already parsed.
- **Syntax that produces code is rejected with advice:** enums, namespaces,
  parameter properties, angle-bracket assertions.
- **The script is checked as the body of an async function**, with the tool
  typings and a short file of sandbox globals. The library is ES2023 with no DOM
  and no Node types, so `fetch`, `setTimeout` and `process` are type errors.
  `console` is declared, because every executor provides it.
- **The checker keeps TypeScript's library files and its last program** between
  scripts. A check takes about 120 ms the first time and about 5 ms afterwards.
- **`lockgate` makes TypeScript the default.** Its `codeMode` passes
  `typescript()` unless the host passes a compiler. Core's default stays plain
  JavaScript, so core keeps no dependency.

## Consequences

- The compiler package is large and needs Node: TypeScript reads its library
  files from disk. Core and the executor do not have this limit.
- When TypeScript 7's API is stable, the package can move to it. The `Compiler`
  interface does not change.
- The list of sandbox globals lives in the compiler. If an executor adds a
  global, the compiler must learn it. This should move into core if a second
  global appears.
