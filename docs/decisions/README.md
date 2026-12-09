<a href="../README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

# Decision records

Short records of decisions that shape the repository. One file per decision,
numbered in order. A record is never edited after it is accepted; a later record
replaces it instead.

| #                                                     | Decision                                                     |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| [0001](0001-component-not-harness.md)                 | Build a component, not a harness                             |
| [0002](0002-monorepo-with-small-packages.md)          | pnpm monorepo with small packages                            |
| [0003](0003-tooling.md)                               | TypeScript, Biome, Vitest, Changesets                        |
| [0004](0004-license.md)                               | Apache-2.0 license                                           |
| [0005](0005-one-event-journal.md)                     | One event journal for trace, audit and replay                |
| [0006](0006-compile-before-sandbox.md)                | Compile and type-check before the sandbox                    |
| [0007](0007-neutral-code-tool.md)                     | A framework-neutral code tool and a `lockgate` package       |
| [0008](0008-standard-schema-in-json-schema-inside.md) | Standard Schema at the edge, JSON Schema inside              |
| [0009](0009-fail-closed.md)                           | Fail closed: effects, policy rules, capabilities             |
| [0010](0010-runtime-neutral-core.md)                  | Runtime-neutral core, one wire protocol, enforced boundaries |
| [0011](0011-host-context.md)                          | Host context per run                                         |
| [0012](0012-what-building-core-changed.md)            | What building core changed                                   |
| [0013](0013-quickjs-executor.md)                      | The QuickJS executor: one WebAssembly instance per run       |
| [0014](0014-typescript-compiler.md)                   | The compiler: TypeScript 6 and type blanking                 |
| [0015](0015-mcp-source.md)                            | The MCP source                                               |
| [0016](0016-ai-sdk-adapter.md)                        | The AI SDK adapter and what every adapter does               |
| [0017](0017-mcp-adapter.md)                           | The MCP adapter and approval through the client              |
| [0018](0018-anthropic-adapter.md)                     | The Anthropic adapter: one tool, two ways to run it          |
| [0019](0019-openai-adapter.md)                        | The OpenAI adapter: two APIs, errors as text                 |
| [0020](0020-approval-across-requests.md)              | Approval across requests: a waiting call is plain JSON       |
| [0021](0021-adapter-conformance.md)                   | The adapter conformance suite: one driver per framework      |
| [0022](0022-openai-agents-adapter.md)                 | The OpenAI Agents adapter: a strict function tool            |
| [0023](0023-langchain-adapter.md)                     | The LangChain adapter: an error message, not a thrown error  |
| [0024](0024-npm-names.md)                             | npm names: `@forceps/lockgate` and `@forceps/lockgate-*`     |
| [0025](0025-resume-once-and-tool-output-limit.md)     | Each pause resumes once, and tool output has a limit         |
| [0026](0026-search-mode.md)                           | Search mode: the script looks up the types it needs          |
| [0027](0027-direct-tools.md)                          | Direct tools: one call without a script                      |
| [0028](0028-mcp-tool-pins.md)                         | Pins for MCP tools: a changed tool does not load             |
| [0028](0028-developer-experience.md)                  | Typed host context, policy rules, repeated resume as failure |
| [0029](0029-quotas.md)                                | Quotas across runs, metering from the journal                |
| [0030](0030-serve-an-api-over-mcp.md)                 | OpenAPI source, MCP over HTTP with OAuth, scopes in policy   |
| [0031](0031-data-flow-labels.md)                      | Data-flow rules: labels on tool output, `after` on rules     |
| [0032](0032-dry-runs-and-idempotency.md)              | Dry runs, approved plans and idempotency keys                |
| [0033](0033-easier-first-use.md)                      | One-call setup, tools from frameworks, hints, CLI in the box |
| [0034](0034-easier-after-the-first-run.md)            | Terminal approve, starter agents, one adapter function       |
| [0035](0035-what-an-integration-asked-for.md)         | Script-friendly check, results for the UI, a smaller prompt  |
| [0036](0036-an-api-that-reads-without-the-docs.md)    | One key per question: rules, show, sandbox, check, watch     |

Template:

```markdown
# NNNN. Title

Status: proposed | accepted | replaced by NNNN
Date: YYYY-MM-DD

## Context

## Decision

## Consequences
```
