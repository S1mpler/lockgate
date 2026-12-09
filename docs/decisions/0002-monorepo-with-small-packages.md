# 0002. pnpm monorepo with small packages

Status: accepted
Date: 2026-12-09

## Context

lockgate integrates with many outside libraries: QuickJS, the MCP SDK, Zod, the
AI SDK, later E2B, Cloudflare and others. Users need only a few of them. A single
package would make every one of them a peer dependency of one package.

## Decision

- One pnpm workspace, packages in `packages/<name>`, published as `@forceps/lockgate-<name>`.
- `@forceps/lockgate-core` holds every interface and has no runtime dependencies.
- Other packages are named `source-*`, `executor-*` or `adapter-*`, depend only
  on core, and never on each other.
- A package is created only when its milestone starts, not in advance.

## Consequences

- Users install exactly what they use.
- Third parties can publish their own executors and adapters against core.
- Releases need a versioning tool (see [0003](0003-tooling.md)).
