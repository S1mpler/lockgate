# Architecture

How the repository is organized and how the packages depend on each other.
For the reasoning behind the design, see the [proposal](proposal.md) and the
[decision records](decisions/README.md).

## A run

```text
 code ──▶ compile ──▶ execute ──▶ bridge ──▶ policy ──▶ tool.invoke()
          strip types   sandbox     one wire     named      host, with
          type-check                protocol     rules      secrets
                 └──────────┴───────────┴───────────┴──▶ journal
```

1. **Compile.** The model writes TypeScript. The compiler strips the types and
   checks the script against the generated `.d.ts`. A type error goes back to the
   model without a sandbox run.
2. **Execute.** The executor runs the JavaScript in a sandbox with hard limits.
3. **Bridge.** Each tool call leaves the sandbox as a JSON message. In-process,
   subprocess and remote executors all speak the same protocol.
4. **Policy.** Named rules decide each call: allow, deny or ask. No match means deny.
5. **Invoke.** The host runs the real tool. Secrets never enter the sandbox.

The host can pass its own context with each run: the session, the tenant, the
user. Policy rules and `invoke` receive it. It stays in the host: it does not
enter the sandbox, the model's view or the journal.

Every stage writes typed events to one **journal**. The journal is the trace,
the audit log and the replay log. Subscribers (`onEvent`, the console reporter,
the OpenTelemetry exporter) are views of it. Resuming a suspended run replays
the journal, so a completed tool call never runs twice.

## Package graph

```text
                    lockgate  (re-exports only)
                        │
  compiler  source-mcp  executor-quickjs  adapter-ai-sdk  testkit
      └─────────┴──────────────┼────────────────┴────────────┘
                         @lockgate/core
```

`core` owns every interface. Every other package implements one of them:

| Kind     | Implements                                               | Packages                                                        |
| -------- | -------------------------------------------------------- | --------------------------------------------------------------- |
| Source   | `ToolSource`: turns something into `ToolDescriptor`s     | `source-mcp`, later `source-openapi`                            |
| Compiler | `Compiler`: TypeScript in, JavaScript or diagnostics out | `compiler`                                                      |
| Executor | `Executor`: runs JavaScript and bridges tool calls       | `executor-quickjs`, later `executor-e2b`, `executor-cloudflare` |
| Adapter  | A function from `CodeTool` to a framework's tool format  | `adapter-ai-sdk`, later `adapter-anthropic`, `adapter-openai`   |
| Exporter | A journal subscriber                                     | later `otel`                                                    |

Rules, enforced by Biome:

- `core` imports no other lockgate package and no Node built-in. It runs on Node,
  Bun, Deno and Workers.
- Every other package imports only `core`. A user combines them in their own code.
- `lockgate` is the exception: it re-exports the common packages and holds no logic.

Third parties can implement the same interfaces without changes in this
repository. `testkit` gives them the conformance tests an executor must pass.

Tools written in code need no source package: `defineTool` in core accepts any
Standard Schema (Zod, Valibot, ArkType) and stores JSON Schema.

## Planned layout of `@lockgate/core`

One folder per concept. Nothing here exists yet.

```text
packages/core/src/
  index.ts           public API, re-exports only
  descriptor/        ToolDescriptor, ToolSource, defineTool, JSON Schema types
  registry/          createRegistry, list, search
  typegen/           ToolDescriptor[] → .d.ts text
  compiler/          Compiler, CompileResult, Diagnostic (interface only)
  executor/          Executor, capabilities, RunRequest, RunResult, RunError
  bridge/            BridgeRequest, BridgeResponse: the wire protocol
  policy/            Verdict, PolicyRule, Decision, defaultPolicy
  journal/           RunEvent, Journal, format version, replay
  code-mode/         codeMode(): runs the four stages and returns a CodeTool
```

## Repository layout

```text
packages/        published packages, one folder each
docs/            proposal, architecture, roadmap, decision records
.changeset/      pending release notes
.github/         CI
```

Folders for `examples/` and `benchmarks/` are added when their first content lands.

## Build and checks

- ESM only, Node 22 or later.
- `tsc --build` with project references compiles every package into its `dist/`.
  No bundler.
- Each package exports a `lockgate-source` condition that points at its `src/`.
  TypeScript and Vitest resolve it, so work across packages needs no build step.
  `src/` is not published.
- `pnpm check` runs Biome (style and package boundaries), the type check, the
  tests, then `publint` and `attw` on every built package.
