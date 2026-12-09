# 0024. npm names: `@forceps/lockgate` and `@forceps/lockgate-*`

Status: accepted
Date: 2026-12-09

## Context

The packages were named `@lockgate/core`, `@lockgate/adapter-openai` and so on.
A scope on npm belongs to the organization or user of the same name, and the
name `lockgate` was not available as an organization. The first release could
not publish any scoped package. The project's maintainer owns the organization
`forceps`.

npm also refused the unscoped name `lockgate` for the main package, because it
is too similar to the existing package `mockdate`.

## Decision

- **The main package is `@forceps/lockgate`.** It re-exports the common setup,
  and most users install only this one. Its subpaths are
  `@forceps/lockgate/openai` and so on.
- **Every other package is `@forceps/lockgate-<name>`**, for example
  `@forceps/lockgate-core` and `@forceps/lockgate-adapter-openai`. The name
  after `lockgate-` is the package's folder name.
- **Nothing else is renamed.** The folders, the repository and the journal's
  format keep their names.

## Consequences

- The scope does not match the project's name. Readers must learn that
  `@forceps` is the publisher.
- The scope protects the names: only members of the organization can publish
  `@forceps/lockgate-*`.
- Every import has the scope in it, which is longer than a plain `lockgate`.
- The rename happened before the first release, so no published version has
  the old names.
- Unscoped names such as `lockgate-core` were free, but anyone could publish a
  look-alike next to them, and npm's similarity rule could refuse them like it
  refused `lockgate`. A new organization such as `lockgatejs` would have needed
  one more name to be free and to be kept.
