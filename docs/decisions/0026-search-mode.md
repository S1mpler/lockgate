# 0026. Search mode: the script looks up the types it needs

Status: accepted
Date: 2026-12-09

## Context

The prompt of the code tool holds the `.d.ts` of every tool. With 158 tools that
is about 32,000 tokens, sent on every turn, more than classic tool definitions,
because the `.d.ts` also holds output types. See [the benchmarks](../benchmarks.md).
The registry could already search its tools, but nothing let the model use it.

## Decision

- **`codeMode({ api: "search" })`** puts the namespaces and their number of
  tools in the prompt, and one function: `codemode.searchTools({ query, limit })`.
  It returns the `.d.ts` of the tools whose name or description match the words
  of the query, at most 25.
- **The search runs inside the code tool, not as a second tool.** Every adapter
  keeps one tool and needs no change. The model runs a script that returns the
  declarations, then writes the script that uses them.
- **`searchTools` is a tool call like any other.** It goes through the policy as
  a read, and the journal records it. A policy that allows no reads must allow
  it by name.
- **The type check sees every tool,** not only those the model looked up. A
  script that calls a tool without looking it up still gets a precise error.
- **A host tool named `searchTools` is refused** in search mode, with an error
  that says to rename it.
- **`ApiDescription` is a union** with `kind: "full"` or `kind: "search"`, so a
  host's own `describe` can tell the two apart.

## Consequences

- Search mode costs one more model turn, and saves more than 90% of the input
  tokens on a large API in the benchmarks.
- Search is by words in names and descriptions. A model that searches with other
  words finds nothing and gets the list of namespaces back. Ranking by meaning
  can come later behind the same function.
- A host that builds `ApiDescription` itself must now set `kind`.
