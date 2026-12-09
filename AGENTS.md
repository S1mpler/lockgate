# Working on lockgate

Guidance for anyone changing this repository, human or agent.

## What this is

A portable Code Mode layer for Node: one `code` tool, a typed API generated
from the host's tools, a pluggable sandbox, and a policy on every tool call.
It is a component, not an agent harness. Read [docs/proposal.md](docs/proposal.md)
and [docs/architecture.md](docs/architecture.md) before larger changes.

## Commands

- `pnpm check` runs lint, typecheck and tests. Run it before you commit.
- `pnpm format` fixes formatting.
- `pnpm test -- <pattern>` runs a subset of tests.

## Code style

- **Readable code instead of comments.** Name things so a comment is not needed.
  Extract a well-named function instead of explaining a block. Comments are for
  _why_ something non-obvious is done, never for _what_ the code does.
  Doc comments on the public API are welcome: they become editor hints.
- **Small modules with one job.** A file that needs a table of contents is two files.
- **Plain functions and data first.** Use a class only when it owns state over time.
- **Types are the documentation.** Prefer discriminated unions over flags and
  optional fields that depend on each other. No `any`; use `unknown` and narrow.
- **Errors are values the model can act on.** An error that reaches the model
  must say what failed and where.
- **Minimal public API.** Export only what users need from `src/index.ts`.
  Everything else stays internal.
- **No new dependency without a reason.** Core has no runtime dependencies.

## Package rules

- `@forceps/lockgate-core` depends on nothing else in the repository and has no runtime
  dependencies. It is runtime-neutral: no `node:` imports, no `process`, no `Buffer`.
- Every other package depends only on `@forceps/lockgate-core`, never on each other.
  The one exception is `@forceps/lockgate`, which only re-exports the others.
- Test files may also import `@forceps/lockgate-testkit`.
- Biome enforces these rules. Do not silence it; change the design instead.
- Heavy or optional third-party libraries (QuickJS, MCP SDK, AI SDK, TypeScript) live in
  the package that needs them, usually as a peer dependency.
- Package names follow `source-*`, `executor-*`, `adapter-*`.
- On npm every package is in the `@forceps` scope: `@forceps/lockgate-<folder name>`,
  and `@forceps/lockgate` for the `lockgate` folder.
  See [decision 0024](docs/decisions/0024-npm-names.md).
- Everything that happens in a run is an event in the journal. A new behavior
  that the journal cannot show is not finished.
- Fail closed. Unknown effect, unmatched policy, unknown journal version: deny.

## Tests

- Tests sit next to the code: `foo.ts` and `foo.test.ts`.
- Test behavior through the public API of the module, not its internals.
- Every executor runs the conformance suite from `@forceps/lockgate-testkit`. It proves
  the sandbox cannot reach the network, the file system or the host environment,
  and that the limits hold.
- Every adapter runs the adapter conformance suite from `@forceps/lockgate-testkit`. It
  proves the adapter keeps the five points of the adapter contract in
  [docs/roadmap.md](docs/roadmap.md#adapters).

## Security

The executor is the security boundary. Never weaken a default to make a test
pass. See [SECURITY.md](SECURITY.md).
