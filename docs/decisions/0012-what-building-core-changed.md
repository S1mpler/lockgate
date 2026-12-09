# 0012. What building core changed

Status: accepted
Date: 2026-12-09

## Context

Writing `@forceps/lockgate-core` showed that some parts of the earlier sketch were more
complex than they needed to be. This record lists what the code does differently
and why.

## Decision

- **Compilers keep line numbers; there are no source maps.** A compiler must
  leave every statement on the line it had in the model's code. Type stripping
  by blanking does this. Errors then point at the right line with no mapping.
  This replaces the source map in [0006](0006-compile-before-sandbox.md).
- **Core builds the program.** Core wraps the script as an async function and
  adds the `codemode` object. An executor provides one host function and
  evaluates the program. It does not need to know the tools.
- **Core assigns call ids.** They are `call-1`, `call-2`, in the order the calls
  reach the bridge. A replayed script produces the same ids, which is what lets
  the journal answer it. Executors do not send ids.
- **Tools are called by their dotted name.** `billing.listInvoices` is
  `codemode.billing.listInvoices`. A name cannot be both a tool and a namespace.
  `ToolDescriptor` has no separate `namespace` field.
- **An oversized result fails the run.** The error tells the model the size, the
  limit and to return less. Cutting JSON in the middle gives the model data it
  cannot trust. This replaces the `truncated` mark in [0009](0009-fail-closed.md).
- **A failed or denied tool call throws in the script** with a plain message.
  The script can catch it and continue.
- **Calls that already started finish before a run suspends.** Otherwise a tool
  could run without its result in the journal, and run again on resume.
- **A resumed script must repeat its earlier calls exactly.** If a call differs
  from the journal, the run fails and no tool is invoked.
- **Core's default compiler is `plainJavaScript()`.** The prompt then asks the
  model for JavaScript. `@forceps/lockgate-compiler` will add TypeScript.
- **Suspend and resume are in core now**, not in v0.2. The journal design could
  not be trusted without them.
- **Snapshot restore is not in the `Executor` interface yet.** It will be added
  with the first executor that supports it.

## Consequences

- An executor is small: evaluate a program, install one function, enforce limits.
- Scripts must be deterministic between a pause and its resume. Executors must
  fix the clock and the random seed for this to hold in practice.
- A listener passed to `onEvent` runs inside the run. If it throws, the run
  fails. This is not handled yet.
