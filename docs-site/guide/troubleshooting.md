# Troubleshooting

The surprises people meet first, and what to change.

## Every tool call is denied

lockgate fails closed. `consoleReporter` and `lockgate journal` print a `hint:`
line under the two denials that come from your setup, with what to change. A
call is denied when:

- **No rule answers it.** The journal shows the rule `no-matching-rule`. Add a
  rule, or end the policy with `...defaultPolicy()`.
- **The policy asked and nobody answered.** A rule answered `ask`, and the
  adapter has no `approve` function, so the answer is no. Pass `approve`, or
  use the adapter's `start` and `resume` to answer in a later request. During
  development, `approve: terminalApprove()` asks you at the terminal. See
  [Approvals](/guide/policies#approvals).
- **The tools came from an MCP server.** Every MCP tool counts as a `write`
  until you declare its effect, so the default policy asks before each one.
  `mcp` warns about this when the tools load. See
  [Effects](/guide/mcp#effects-every-mcp-tool-writes-until-you-say-otherwise).

To see which rule decided, test the policy alone:

```ts
await checkPolicy(policy, { tool: "crm.update", effects: "write" });
// { kind: "ask", prompt: "Allow crm.update to make changes?", rule: "ask-before-write" }
```

## The model's code does not compile

With `@forceps/lockgate`, the model writes TypeScript and it is type-checked
against your tools before it runs. A wrong argument fails the run with the line
and the compiler's message, and the model usually fixes it in the next turn. The
journal records it as `compile.rejected`.

The default check accepts what a model writes naturally: a string from a
variable where a tool wants one of a few values, and a parameter without a type.
If you chose `typescript({ strictness: "strict" })`, those are errors, each with
a hint. See [TypeScript or JavaScript](/guide/sandbox#typescript-or-javascript).

If the model keeps getting a type wrong, look at what it reads:

```sh
npx lockgate typings lockgate.config.ts
```

Better descriptions and `examples` on the tool help more than a longer prompt.

## The script reads a property that is not there

A tool without an `output` schema returns `any` to the script, so the type check
cannot catch a wrong property name. The script fails at run time and the model
needs one more turn. `lockgate typings` lists these tools, and so does
`code.untypedTools`. Give each an `output` schema.

## The output is too large

A run fails when the script returns more than `maxOutputBytes` (64 KB), or a
tool returns more than `maxToolOutputBytes` (1 MB). Ask the model to return only
what it needs, or raise the limit:

```ts
codeTool({ tools, limits: { maxOutputBytes: 256 * 1024 } });
```

A [direct call](/guide/direct-tools) that returns too much tells the model to
use the code tool instead, which can filter the data before it returns. If the
whole result is for your UI, give the tool a
[`toModel`](/guide/direct-tools#a-large-result). If a script's result is for the
person and not the model, let the script [show it](/guide/artifacts).

## It works locally and fails when deployed

A bundler leaves out the sandbox's WebAssembly, which is read from a file. See
[Next.js and serverless](/guide/nextjs).

## A resume is refused

Each pause can be resumed once. A second `resume` of the same journal gives a
failed run, `The call … was already resumed`, and does not run the call again.
This protects you from running an approved payment twice when a request is
retried.

With several processes, the default ledger only knows its own process. Pass
`resumes` to `codeTool`, with a ledger backed by a shared store.

## The run hits the time limit

The default limit is 30 seconds of wall-clock time for the whole run, tool calls
included. A slow tool counts against it, and a run that waited for a person
starts the time again when it resumes. Raise `limits.timeoutMs`, or make the tool faster. The
QuickJS sandbox has no timers, so a script cannot wait with `setTimeout`.

## The process does not exit

A tool source can hold a connection open, as `mcp()` does. Close the sources
when you are done:

```ts
await code.close();
```

## The CLI cannot import my module

`lockgate typings` and `lockgate run` import your module. A TypeScript module
needs a Node that loads TypeScript, 23.6 or later, or a loader:

```sh
npm install --save-dev tsx
NODE_OPTIONS="--import tsx" npx lockgate typings lockgate.config.ts
```

## I want to try a script without a model

```sh
npx lockgate run lockgate.config.ts --code 'return await codemode.crm.find({ id: "42" });'
```

It runs on your executor, against your tools and policy, asks you at the
terminal when the policy asks, and prints every step. The `lockgate` command
comes with `@forceps/lockgate`. With no module yet, `npx lockgate init` writes
one that runs, and `--adapter` adds an agent for your framework. See [the CLI](/packages/cli).
