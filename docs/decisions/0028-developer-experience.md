# 0028. Typed host context, policy rules and a repeated resume as a failed run

Status: accepted
Date: 2026-12-09

## Context

Three things made lockgate harder to use than it needed to be:

- The host context was `unknown` everywhere. Every policy rule that read it cast
  it, and the adapters' `context` functions returned `unknown`, so a typo in the
  session's shape reached production.
- A policy was a list of hand-written `{ name, decide }` objects. Most rules say
  "these tools, maybe under this condition, get this verdict", and each one
  repeated the matching and the naming.
- A second resume of the same pause threw, while every other way a run ends is
  a `CodeResult`. Hosts had to wrap one call in `try` for one case.

## Decision

- **One type parameter for the host context.** `codeMode<HostContext>` types
  `Policy<HostContext>`, `RunOptions<HostContext>` and the returned
  `CodeTool<HostContext>`. Each adapter infers it from the code tool and types
  its `context` function. Every parameter defaults to `unknown`, so code that
  gives none compiles as before. Tool descriptors stay untyped: the registry
  mixes tools from many sources, and a tool declares the context it expects on
  its own `invoke`.
- **`allow`, `deny` and `ask` build rules.** They take a full name, a namespace
  pattern `"billing.*"`, `"*"` or a list, and an optional `when`. A pattern with
  a `*` anywhere else is refused when the rule is built, so a typo cannot turn
  into a rule that matches nothing. A rule names itself after its verdict and
  patterns, so the journal says which rule decided. Hand-written rules still
  work and mix with these.
- **`checkPolicy` asks a policy about one call** without a sandbox, through the
  same `decide` a run uses, so a test sees what a run would decide.
- **A repeated resume returns a failed run.** The `run.failed` event is added to
  a copy of the stored journal, so the refusal is in the journal and the stored
  copy is unchanged. This replaces the "refuses with an error" of
  [0025](0025-resume-once-and-tool-output-limit.md). A journal that cannot be
  resumed at all, such as one of an unknown format version, still rejects: that
  is a host bug, not a run.

## Consequences

- Breaking for hosts that caught the thrown error of a repeated resume. They
  now check `status === "failed"`.
- `defineTool` returns a `DefinedTool` that keeps its schema types. It is still a
  `ToolDescriptor`, so it goes into a registry unchanged.
- `@forceps/lockgate-cli` and `@forceps/lockgate-otel` are new packages. Both
  depend only on core. The CLI reads the host's module with a dynamic `import`,
  so a TypeScript module needs a Node that strips types, or a loader.
