# Architecture

How the repository is organized and how the packages depend on each other.
For the reasoning behind the design, see the [proposal](proposal.md).

## Runtime flow

```text
 tool sources            registry                 model
 (MCP, Zod, ...)  ──▶  ToolDescriptor[]  ──▶  .d.ts + one `code` tool
                                                   │ writes TypeScript
                                                   ▼
 host: tool.invoke() ◀── policy ◀── bridge ◀── executor (sandbox)
        (secrets)      allow/deny/ask           runs the script
```

## Package graph

```text
              @lockgate/core
     ┌────────┬──────┴───────┬────────────┐
 source-mcp  source-zod  executor-quickjs  adapter-ai-sdk
```

`core` owns every interface. Every other package implements one of them:

| Kind     | Implements                                                 | Examples                                                                        |
| -------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Source   | `ToolSource`: turns something into `ToolDescriptor`s       | `source-mcp`, `source-zod`, later `source-openapi`                              |
| Executor | `Executor`: runs model-written code and bridges tool calls | `executor-quickjs`, later `executor-e2b`, `executor-cloudflare`                 |
| Adapter  | Exposes the `code` tool in a framework's tool format       | `adapter-ai-sdk`, later `adapter-anthropic`, `adapter-openai`, `adapter-mastra` |

Extension packages never import each other. A user combines them in their own code.
Third-party packages can implement the same interfaces without changes in this
repository.

## Planned layout of `@lockgate/core`

One folder per concept from the proposal. Nothing here exists yet.

```text
packages/core/src/
  index.ts           public API, re-exports only
  descriptor/        ToolDescriptor, ToolSource, JSON Schema types
  registry/          createRegistry, list, search
  typegen/           ToolDescriptor[] → .d.ts text
  executor/          Executor, RunRequest, RunResult, RunError
  policy/            Decision, Policy, defaultPolicy
  code-mode/         codeMode(): ties registry, executor and policy together
```

## Repository layout

```text
packages/        published packages, one folder each
docs/            proposal, architecture, roadmap, decision records
.changeset/      pending release notes
.github/         CI
```

Folders for `examples/` and `benchmarks/` are added when their first content lands.

## Build

- ESM only, Node 22 or later.
- `tsc --build` with project references compiles every package into its `dist/`.
  No bundler.
- Each package exports a `lockgate-source` condition that points at
  `src/index.ts`. TypeScript and Vitest resolve it, so work across packages
  needs no build step. Published consumers never see the condition's target,
  because `src/` is not published.
