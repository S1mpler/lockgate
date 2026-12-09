# Contributing

## Setup

You need Node 22 or later and [pnpm](https://pnpm.io) (`corepack enable` picks
the version from `package.json`).

```bash
pnpm install
pnpm check
```

## Commands

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `pnpm build`         | Compile every package with TypeScript project references        |
| `pnpm typecheck`     | Same as `build`; incremental, so it is fast after the first run |
| `pnpm test`          | Run all tests with Vitest                                       |
| `pnpm lint`          | Lint and check formatting with Biome                            |
| `pnpm format`        | Fix formatting and safe lint issues                             |
| `pnpm lint:packages` | Build, then check every package with `publint` and `attw`       |
| `pnpm check`         | Lint, typecheck, test and package checks; CI runs the same      |
| `pnpm changeset`     | Describe a change for the next release                          |

Tests run against the TypeScript sources, so you do not need to build first.

## Code style

The full guide is in [AGENTS.md](AGENTS.md). In short: write code that reads
well without comments, keep modules small, and keep the public API minimal.

## Pull requests

- One topic per pull request.
- Add a changeset (`pnpm changeset`) if a published package changes.
- Add tests for new behavior.
- Security-sensitive changes (executors, the bridge, policies) need a short note
  on how they affect the threat model in [SECURITY.md](SECURITY.md).
