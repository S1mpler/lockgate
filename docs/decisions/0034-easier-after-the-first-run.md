# 0034. Easier after the first run

Status: accepted
Date: 2026-12-09

## Context

[0033](0033-easier-first-use.md) shortened the way to a code tool. Five things
still stood between that code tool and an agent that works:

- The default policy asks a person before a write, and no adapter has an
  `approve` until the host writes one. The first write was denied. Every example
  in the repository had its own function that asks at the terminal.
- `lockgate init` wrote the tools, not the agent. The host still wired the
  model, the adapter and the approval by hand. And `init` writes TypeScript,
  which a Node before 23.6 does not import: the CLI failed with Node's own error.
- The README and the guides built the code tool with `codeMode`, a registry, an
  executor and a policy, after the quick start had said `codeTool` does that.
- Every adapter had two functions, such as `aiSdkTool` and `aiSdkTools`. A host
  changed function when it added `direct`.
- `codeTool({ tools: [mcp(url)] })` left the host no handle to close the
  connection, and the code tool had no way to close it.

## Decision

- **`terminalApprove()`** is an `approve` that asks at the terminal, one question
  at a time. It lives in `@forceps/lockgate-cli`, because core has no `node:`
  imports, and `@forceps/lockgate` exports it. The `run` command uses the same
  function. Without a terminal the answer is no, as before. It is for
  development; the guides say a deployed application asks its own user.
- **`lockgate init --adapter <name>`** also writes `lockgate.agent.ts`: an agent
  for that adapter with a model, `terminalApprove()` and a printed journal per
  run. The starter tools now have one that writes, so the first run shows an
  approval. A test type-checks the files of every adapter against the packages.
  When the CLI cannot import a TypeScript module, it says which Node loads
  TypeScript and how to use a loader.
- **The guides use `codeTool`.** `codeMode` stays for a host without the main
  package or with a registry of its own, and has one section in the quick start.
  The READMEs of the scoped packages keep `codeMode`, which is what they have.
- **The plural function is the adapter's function.** `aiSdkTools`,
  `anthropicTools`, `openaiTools`, `openaiAgentsTools` and `langchainTools`
  return the code tool and the direct tools, so they fit with and without
  `direct`. The singular functions are removed, with the types `AnthropicTool`
  and `OpenAITool` of what they returned. Two functions that do the same are
  cheapest to merge before 1.0.
- **`close()` on the code tool, the registry and a tool source.** A `ToolSource`
  may have `close`. The registry closes every source that was added, once, and
  throws the first failure after it tried them all. `code.close()` calls it. The
  CLI closes the code tool after `typings` and `run`.

## Consequences

- Breaking for every host that calls a singular adapter function. It changes
  `tools: { code: aiSdkTool(code) }` to `tools: aiSdkTools(code)`, a one-tool
  array to the array the plural function returns, and for the Anthropic and
  OpenAI SDKs `definition` to `definitions`, with the tool's name in each call
  it hands to `handle` and `start`.
- The three example apps install the published package, so they keep the
  singular functions until they move to the release with this change.
- `CodeTool` and `ToolRegistry` each have one more required method, `close`. A
  hand-written one must add it.
- `code.close()` closes the sources of the registry it was given. Two code
  tools on one registry share them: close once, when both are done.
- `@forceps/lockgate` now imports the CLI package from its main entry, for
  `terminalApprove`. The CLI has no dependency but core.
- A source that was closed is not opened again. Its tools fail when called.
- `close` is not an event in the journal: it is not part of a run.
- `Symbol.asyncDispose` is left out until the packages target a library that
  has it.
