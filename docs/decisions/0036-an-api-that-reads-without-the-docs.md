# 0036. An API that reads without the docs

Status: accepted
Date: 2026-12-09

## Context

After [0035](0035-what-an-integration-asked-for.md), `codeTool` had eighteen
options in one flat list. Writing an example that used all of them needed
comment headers to be readable. Four things made it hard to guess:

- **Options sat far from what they describe.** `direct`, `inputsDefinedBy` and
  `nullableAsOptional` are facts about a tool, and were functions and flags on
  the code tool.
- **One concept had several words.** What the model reads of a result was
  `toModel` on a tool and `forModel` on a direct tool. A host declared
  `artifacts` and a script called `show`. A quota was a kind of rule with an
  option and a store of its own.
- **Names described the mechanism.** `api: "search"`, `onEvent`,
  `compiler: typescript({ strictness })`, `maxOutputBytes`, `timeoutMs`.
- **Common choices needed an import.** A stricter check meant importing the
  compiler. Two listeners meant writing a function that calls both.

No release with these names has users yet, so the names can change without a
deprecation.

## Decision

`codeTool` has one key per question a host asks:

| Key       | The question                        | Was                     |
| --------- | ----------------------------------- | ----------------------- |
| `tools`   | What can a script call?             | `tools`                 |
| `rules`   | What may it do?                     | `policy`, `quotas`      |
| `show`    | What can it put in front of a user? | `artifacts`             |
| `sandbox` | Where does it run, within what?     | `executor`, `limits`    |
| `check`   | How is it checked before it runs?   | `compiler`              |
| `prompt`  | What does the model read?           | `api`, `describe`       |
| `store`   | Where does shared state live?       | `quotaStore`, `resumes` |
| `watch`   | Who sees what happens?              | `onEvent`               |

- **`rules`** is the list of `allow`, `ask` and `deny`, and `defaultRules()` is
  the default. `limit(tools, { per, max, every })` is an entry of the same
  list: it counts the calls the other rules allowed. `per` gets the host
  context first, because that is what it reads.
- **`show`** has the name a script calls: `show: { table }` gives
  `codemode.show.table(...)`. It stays a key of its own. What a script can show
  is declared apart from what it can call, though each is still a tool call
  that passes the rules and is in the journal.
- **`sandbox`** holds the executor and the limits. Times and sizes take a unit:
  `timeout: "20s"`, `memory: "64mb"`, `maxOutput: "64kb"`. A number is
  milliseconds or bytes. A text that cannot be read fails when the code tool is
  built, with the option's name. An executor still receives `RunLimits` in
  milliseconds and bytes: the `Executor` interface does not change.
- **`check`** is `"script"`, `"strict"` or `"off"`, or a compiler such as
  `plainJavaScript()`.
- **`prompt`** is `{ discovery: "full" | "search", describe }`. Search stays a
  choice of the host. Switching by itself above a size would change the prompt
  of a running application when its API grows.
- **`store`** is `{ limits, resumes }`. The two keep their own interfaces,
  because each needs a different atomic step from the store behind it.
- **`watch`** takes a listener or a list. `otelListener()` is `otel()`.

Facts about a tool are on the tool:

- `direct: true` lets the model call it directly. A source takes
  `direct: true` or the names.
- `forModel` is what the model reads of a direct call. It is the one word for
  that on tools, direct tools and the AI SDK adapter's `output`.
- `alsoKnownAs` names the tool the model already has with the same input.
- `nullMeansUnused` lets a script leave out properties that may be `null`.
- A source of framework tools takes `reads` and `destructive`, lists of names,
  in place of a map from name to effect. The MCP and OpenAPI sources keep
  `effects`, where the host corrects what a server or a document says.

`codeMode` in core takes the same keys, with `registry` for `tools` and
`compiler` for `check`, because core has no compiler and no sandbox of its own.

## Consequences

- Every host changes its `codeTool` call. Nothing is deprecated: the old names
  are gone.
- A tool that two agents share, direct in one and not in the other, is marked
  where it is loaded: `direct` on the source, or a copy of the tool with
  `direct: true`.
- The words in errors follow: "the limit", "the default rules".
- The journal does not change. Its events still say `quota`, because stored
  journals must stay readable.
- `onWarning` is still a key of `codeTool`. A warning is about the setup, not
  about a run, so it is not an event for `watch`.
