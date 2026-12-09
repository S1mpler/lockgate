# 0003. TypeScript, Biome, Vitest, Changesets

Status: accepted
Date: 2026-12-09

## Context

A solo maintainer needs few tools, each with one job and little configuration.

## Decision

- **TypeScript** with `tsc --build` and project references. No bundler: the
  packages are libraries, and plain `tsc` output is easy to debug.
- **ESM only**, Node 22 or later.
- **Strict compiler options**, including `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`.
- **Biome** for lint and format in one tool and one config file.
- **Vitest** for tests, run against the TypeScript sources through the
  `lockgate-source` export condition.
- **Changesets** for versions and changelogs.
- **GitHub Actions** for CI on Node 22 and 24.

## Consequences

- No build step during development.
- Biome has fewer type-aware rules than typescript-eslint; strict compiler
  options cover most of that gap.
