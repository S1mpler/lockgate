# 0006. Compile and type-check before the sandbox

Status: accepted
Date: 2026-12-09

## Context

The model writes TypeScript, but QuickJS and most sandboxes run JavaScript.
The first sketch passed `typings` to the executor and left the conversion
undefined. Every executor would have solved it again, each in its own way.

## Decision

- A run has a compile stage before the executor. Core defines the `Compiler`
  interface; `@forceps/lockgate-compiler` is the default implementation.
- The compiler strips types and returns a source map. It can also check the
  script against the generated `.d.ts`.
- A script with type errors is rejected. The diagnostics go back to the model
  and no sandbox run is spent.
- Executors receive JavaScript only. `typings` is not part of `RunRequest`.
- `RunError.line` is mapped through the source map to the code the model wrote.

## Consequences

- A wrong field name costs one cheap round trip, not a failed run.
- The compiler is a package of its own because type-checking needs the
  TypeScript compiler, which core must not depend on.
- The library for type stripping is still open. It must run outside Node.
