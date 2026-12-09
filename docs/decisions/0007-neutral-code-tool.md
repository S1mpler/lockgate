# 0007. A framework-neutral code tool and a `lockgate` package

Status: accepted
Date: 2026-12-09

## Context

The first sketch had `code.asAiSdkTool()`. That puts knowledge of one framework
into core and breaks [0002](0002-monorepo-with-small-packages.md). It also made
the first example need five installs.

## Decision

- `codeMode()` returns a `CodeTool`: name, description, input schema, typings,
  `execute` and `resume`. It is in no framework's format.
- An adapter is a function from `CodeTool` to a framework's tool, for example
  `aiSdkTool(code)`. A framework without an adapter needs about five lines.
- The description and the typings are plain strings on the tool. They can be
  printed, overridden and snapshot-tested, because they are a prompt.
- An unscoped `lockgate` package re-exports the common packages through subpaths
  (`lockgate`, `lockgate/quickjs`, `lockgate/mcp`, `lockgate/ai-sdk`,
  `lockgate/compiler`). It holds no logic.

## Consequences

- One install for the first example; scoped packages for precise installs.
- `lockgate` is the only package allowed to depend on more than core.
- Adapters stay small, so a new major version of a framework is a small change.
