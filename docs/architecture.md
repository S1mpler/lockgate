<a href="README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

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

Core turns the compiled script into a complete program: it adds the `codemode`
object, whose functions call one host function. An executor only has to evaluate
the program and provide that function. A tool named `billing.listInvoices` is
called as `codemode.billing.listInvoices(input)`.

Every stage writes typed events to one **journal**. The journal is the trace,
the audit log and the replay log. The listeners in `watch`, such as the console
reporter and the OpenTelemetry exporter, are views of it. Resuming a suspended run replays
the journal, so a completed tool call never runs twice.

## Package graph

```text
                    lockgate  (re-exports, TypeScript by default)
                        │
  compiler  source-mcp  executor-quickjs  adapter-*  testkit
      └─────────┴──────────────┼──────────────┴─────────┘
                         @forceps/lockgate-core
```

`core` owns every interface. Every other package implements one of them:

| Kind     | Implements                                               | Packages                                                                                                             |
| -------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Source   | `ToolSource`: turns something into `ToolDescriptor`s     | `source-mcp`, later `source-openapi`                                                                                 |
| Compiler | `Compiler`: TypeScript in, JavaScript or diagnostics out | `compiler`                                                                                                           |
| Executor | `Executor`: runs JavaScript and bridges tool calls       | `executor-quickjs`, later `executor-e2b`, `executor-cloudflare`                                                      |
| Adapter  | A function from `CodeTool` to a framework's tool format  | `adapter-ai-sdk`, `adapter-mcp`, `adapter-anthropic`, `adapter-openai`, `adapter-openai-agents`, `adapter-langchain` |
| Exporter | A journal subscriber                                     | later `otel`                                                                                                         |

Rules, enforced by Biome:

- `core` imports no other lockgate package and no Node built-in. It runs on Node,
  Bun, Deno and Workers.
- Every other package imports only `core`. A user combines them in their own code.
- `@forceps/lockgate` is the exception: it re-exports the common packages. Its only logic
  is one default: `codeMode` uses the TypeScript compiler.

Third parties can implement the same interfaces without changes in this
repository. `testkit` gives them the conformance tests an executor must pass.

Tools written in code need no source package: `defineTool` in core accepts any
Standard Schema (Zod, Valibot, ArkType) and stores JSON Schema.

## Planned layout of `@forceps/lockgate-core`

One folder per concept.

```text
packages/core/src/
  index.ts           public API, re-exports only
  json.ts            Json and JSON Schema types
  descriptor/        ToolDescriptor, CallContext, defineTool, Standard Schema, tool names
  registry/          createRegistry: add, list, get, search, typings
  typegen/           JSON Schema → TypeScript type text; tools → .d.ts
  compiler/          Compiler interface, plainJavaScript()
  executor/          Executor, capabilities, RunRequest, RunResult
  bridge/            BridgeRequest, BridgeResponse: the wire protocol
  policy/            Verdict, PolicyRule, decide(), defaultRules()
  journal/           RunEvent, Journal, the recorder
  code-mode/         codeMode(), one script run, the tool bridge, replay, the program wrapper
  test-support/      an unsandboxed executor and a test schema; not published
```

## Repository layout

```text
packages/        published packages, one folder each
examples/        one runnable example per adapter; not published
benchmarks/      tokens and turns, classic tool calling against lockgate; not published
docs/            proposal, architecture, roadmap, decision records
.changeset/      pending release notes
.github/         CI
```

## Build and checks

- ESM only, Node 22 or later.
- `tsc --build` with project references compiles every package into its `dist/`.
  No bundler.
- Each package exports a `lockgate-source` condition that points at its `src/`.
  TypeScript and Vitest resolve it, so work across packages needs no build step.
  `src/` is not published.
- `pnpm check` runs Biome (style and package boundaries), the type check, the
  tests, then `publint` and `attw` on every built package.
