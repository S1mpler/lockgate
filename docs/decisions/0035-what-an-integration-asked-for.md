# 0035. What an integration asked for

Status: accepted
Date: 2026-12-09

## Context

A team put `@forceps/lockgate@0.3.0` into a Next.js application with the AI SDK
and Zod 3, and wrote down where it cost them time. The list had twelve points.
They come down to five problems:

- **The type check was stricter than the scripts a model writes.** A string
  from a variable was refused where a tool wants one of a few values, and a
  parameter without a type was an error. Each cost a model turn, on scripts
  that were right.
- **Results had one path, through the model.** A direct tool whose result feeds
  a map was cut off at `maxOutputBytes`, which exists for the model's context.
  A script that made a table for the person had to return it to the model.
- **The prompt repeated itself.** A shape that ten tools share was written ten
  times. A tool the model also had on its own was described twice unless it was
  in `direct`. Schemas for strict providers made every script spell out `null`
  for each property it did not use.
- **The AI SDK adapter fit one setup.** Tools built per request needed a code
  tool per request. `tools.code` was not typed. A UI could not tell which tools
  a script had called. Only AI SDK 7 was allowed. Zod 3 schemas were refused
  by `defineTool` with no way on.
- **A deployment needed knowledge that was written nowhere.** The compiler read
  TypeScript's library files from disk, which a bundled function does not have,
  and nothing said what `next.config` needs. Importing `codeTool` loaded the
  command line.

## Decision

The names in this record are the ones it was written with.
[0036](0036-an-api-that-reads-without-the-docs.md) renamed several before a
release: `toModel` is `forModel`, `artifacts` is `show`, `limits` is `sandbox`,
and `direct`, `inputsDefinedBy` and `nullableAsOptional` became facts on a tool.

**The check is made for scripts.** `typescript()` has a `strictness`, and its
default is `"script"`: `strict` TypeScript, minus the errors about an implicit
`any`, and with enums of strings left open in the types the script is checked
against (`"a" | "b" | (string & {})`). The prompt still shows the closed enum.
This is not `noImplicitAny: false`, which turns `const totals = []` into an
array of `never`. It weakens no boundary: a tool validates its input when the
call runs, and the executor is the security boundary, not the compiler.
`"strict"` is the old check, and its two common errors now end with a hint.

**A result can pass the model by.**

- A tool has an optional `toModel(output, input)`. For a direct call the run
  keeps the whole output as `value` and records what the model reads as
  `modelValue`, on the result and on `run.completed`. Adapters send
  `modelValueOf(run)`. It must be a pure function, because the AI SDK asks for
  the model's reading again in later requests. A script gets the whole output.
- `limits.maxDirectOutputBytes` limits what the model reads of a direct call.
  It defaults to `maxOutputBytes`.
- `codeMode({ artifacts })` gives a script `codemode.show.<name>(value)`. An
  artifact is a tool named `show.<name>` with the effect `read`, so it passes
  the policy and is in the journal like every call, and the journal format does
  not change. A completed result lists them in `artifacts`, read from the
  journal. A host tool named `show.…` next to `artifacts` is refused.

**The prompt says a thing once.**

- An object type of 80 characters or more that appears twice is declared above
  the API and referred to by name. The name comes from `title`, the `$defs`
  key, the property, or the tool. Two shapes are the same when their rendered
  types are equal.
- `inputsDefinedBy` names the definition the model already has of a tool's
  input. `direct` uses the same mechanism.
- `nullableAsOptional` makes a required property that allows `null` optional
  for a script, and fills in `null` before the policy and the journal see the
  input.

**The AI SDK adapter fits more setups.**

- `fromAiSdkTools` takes a function from the host context to the tools. It
  runs once at load with a context that throws when read, because a silent
  `undefined` would build tools for no one, and once per run after that.
- `aiSdkTools` returns `AiSdkTools`, where `code` is `Tool<{ code: string }>`.
  `output` shapes what a tool returns and what the model reads of it;
  `runDetails` is the shape a UI wants. `strict` is passed on. Core exports
  `toolsCalledIn(journal)`.
- The peer range is `ai@^6 || ^7`. The adapter's tests and its type check run
  against both versions on every change.
- `withJsonSchema(schema, jsonSchema)` gives a schema that only validates the
  JSON Schema it lacks. That is the way for Zod 3.

**A deployment is described.**

- The compiler carries the TypeScript library declarations as text, generated
  from the TypeScript version it depends on, and reads no file.
- `@forceps/lockgate/next` exports `lockgateServerPackages` and
  `lockgateTraceFiles()`, and imports nothing.
- `terminalApprove` in `@forceps/lockgate` loads the command line when it is
  first called.
- `codeTool` warns when tools declare no output.
- The guides have a page for Next.js with a chat route and its UI, and say that
  `timeoutMs` is wall-clock time for the whole run and starts again on resume.

## Consequences

- A script that `strict` TypeScript rejects for an implicit `any` or a widened
  string now runs. A wrong enum value is caught by the tool's validation, one
  step later than before, with the tool's error. A host that wants the old
  check passes `typescript({ strictness: "strict" })`.
- A completed `CodeResult` always has `artifacts`, `RunLimits` has
  `maxDirectOutputBytes`, and `ApiDescription` has `artifacts`. An executor or
  a `describe` written against 0.3 needs the new fields.
- `terminalApprove` stays in the main package. Moving it to a `/dev` entry would
  have broken every starter `lockgate init` wrote; loading it late gives the
  same saving.
- The main package still installs every adapter. Making them optional would
  break the one-install setup of [0033](0033-easier-first-use.md), so the
  installation guide names the four packages a production build needs instead.
- The compiler package grows by about 150 KB of declarations and no longer
  depends on where TypeScript's files are.
- The Next.js lists are tested against the installed packages, not on a
  deployment.
