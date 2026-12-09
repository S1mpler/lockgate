# 0033. A shorter way to the first run

Status: accepted
Date: 2026-12-09

## Context

A new host met five obstacles before its first useful run:

- It wrote every tool again with `defineTool`, although its agent already had
  them in the format of its framework.
- It made a registry, a sandbox and a policy, although almost every host passes
  the same three.
- Its first run was often denied, because the adapter had no `approve` or no
  rule matched. The model was told why. The developer was not told what to change.
- The guides said `npx lockgate …`, but the command was in a package that
  `@forceps/lockgate` did not install.
- A tool without an output schema is `any` to the script, so a wrong property
  name passed the type check and cost a model turn. Nothing said which tools
  these were.

## Decision

- **`from…Tools` in the adapters.** `fromAiSdkTools`, `fromLangChainTools` and
  `fromOpenAIAgentsTools` return a `ToolSource`, like `mcp()`. The shared part is
  `frameworkTools` in core: it names the tools under a required namespace, gives
  each its effect and warns. A tool whose effect the host did not declare is a
  `write` with `effectsSource: "assumed"`, as for an MCP tool. The framework's
  own approval flag is not read, so the policy stays the only gate. Tools the
  host cannot run are left out with a warning. The Anthropic and OpenAI SDKs
  hold no function to run, so they get no converter.
- **`codeTool({ tools })` in `@forceps/lockgate`.** It makes the registry and
  defaults to QuickJS, the TypeScript compiler and `defaultPolicy()`. It is
  async, because sources load. QuickJS is imported on first use, so a host with
  its own executor does not load it. Core keeps `codeMode` with every part
  explicit, because core has no sandbox to default to.
- **Hints in `describeEvent`.** Under a denial because nobody could be asked,
  and under one because no rule matched, the console reporter and
  `formatJournal` print a `hint:` line for the developer. The journal and the
  text the model reads are unchanged. There is no warning outside the reporter:
  a host may leave out `approve` on purpose, and that is documented behavior.
- **The `lockgate` command is in `@forceps/lockgate`**, which now depends on
  `@forceps/lockgate-cli` and has a `bin` that calls it. `lockgate init` writes a
  starter module and never overwrites a file.
- **`code.untypedTools`** names the tools without an output schema, and
  `lockgate typings` prints them. There is no warning when tools load: most MCP
  and LangChain tools declare no output, and a warning the host cannot act on
  is noise.

## Consequences

- `CodeTool` has one more required property, `untypedTools`. A hand-written
  `CodeTool`, as some tests have, must add it.
- A converted tool receives only what lockgate has for a call. An AI SDK tool
  that reads `messages` gets an empty list.
- A host that converts its tools and still gives the originals to the model
  has a way around the policy. The guides say to give the code tool in their
  place, and to use `direct` for single calls.
- `scriptNameFor` now exists in core and, as before, in `source-mcp` and
  `source-openapi`. The sources can move to the core one later.
- `@forceps/lockgate` installs the CLI, which adds no dependency of its own.
