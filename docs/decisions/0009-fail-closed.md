# 0009. Fail closed: effects, policy rules, capabilities

Status: accepted
Date: 2026-12-09

## Context

In the first sketch `effects` was optional and the default policy did not say
what a missing value meant. An `allow` decision carried no reason. Nothing told
the host what kind of sandbox it was running.

## Decision

- `effects` is required on every descriptor. A source that does not know the
  effect sets `write`.
- `effectsSource` records where the value came from: `declared` by the host,
  `hinted` by a server, or `assumed`. Hints from an MCP server are used only
  when the host opts in for that server.
- A policy is a list of named rules. The first rule with a verdict wins. A call
  that no rule matches is denied. Every decision records the rule's name.
- An executor declares its `capabilities` as data: isolation level, network
  access, snapshot support. Each run records them in its journal.
- A result cut at the output limit is marked `truncated`.

## Consequences

- A new MCP server asks for approval on every call until the host declares its
  effects or trusts its hints. This is less convenient and that is intended.
- The journal can always answer "why was this call allowed?".
