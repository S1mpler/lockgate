# @forceps/lockgate-cli

See what the model sees, run a script without a model, and read stored journals.

The `lockgate` command comes with `@forceps/lockgate`. Install this package only
if you use the scoped packages without it:

```sh
npm install --save-dev @forceps/lockgate-cli
```

The CLI loads a module of yours that exports the code tool, as `default` or as
`code`: the result of `codeMode`, or a function that returns it.

```ts
// lockgate.config.ts
export default codeMode({ registry, rules, sandbox: { executor: quickjs() } });
```

TypeScript modules need a Node that loads them, 23.6 or later, or a loader:
`NODE_OPTIONS="--import tsx" npx lockgate …`. The CLI says so when it cannot
import your module.

After `typings` and `run`, the CLI closes the code tool, so a connection to an
MCP server does not keep the process open.

## Start from a module that runs

```sh
npx lockgate init
```

Writes `lockgate.config.ts` with two tools, one that reads and one that writes,
and a code tool, and prints the commands to try it. Give a file name to write
somewhere else. A file that is already there is left as it is.

```sh
npx lockgate init --adapter ai-sdk
```

With `--adapter`, it also writes `lockgate.agent.ts` next to the tools: an agent
that gives the code tool to a model through that adapter, asks you at the
terminal before a write and prints each run. The adapters are `ai-sdk`,
`anthropic`, `openai`, `openai-agents`, `langchain` and `mcp-server`. When the
tools are already there, it keeps them and adds the agent.

## An `approve` for the terminal

`terminalApprove()` is the `approve` the `run` command uses, for an agent you
run at a terminal during development:

```ts
import { terminalApprove } from "@forceps/lockgate-cli";

aiSdkTools(code, { approve: terminalApprove() });
```

It asks one question at a time, with the tool, its input and the rule that
asked. Without a terminal, the answer is no. `@forceps/lockgate` exports it too.

## See what the model sees

```sh
npx lockgate typings lockgate.config.ts
```

Prints the code tool's prompt and the generated `.d.ts`, with their size in
characters and a rough count of tokens. Use it to compare the full API with
[search mode](https://s1mpler.github.io/lockgate/docs/guide/search-mode).

It also lists the tools without an output type. A script reads their result as
`any`, so a wrong property name fails at run time. Give each an `output` schema.

## Run a script without a model

```sh
npx lockgate run lockgate.config.ts script.ts
npx lockgate run lockgate.config.ts --code 'return await codemode.crm.find({ id: "42" });'
```

The script runs on your executor, against your tools and your policy, and prints
every step. When the policy asks, the CLI asks you at the terminal; without a
terminal the answer is no.

| Option             | What it does                                            |
| ------------------ | ------------------------------------------------------- |
| `--context <json>` | The host context of the run, as `execute` would get it. |
| `--yes`            | Approve every call the policy asks about.               |
| `--journal <file>` | Save the run's journal as JSON.                         |

The exit code is 0 when the run completes, 1 when it fails and 2 for a mistake
in the command.

## Read a stored journal

```sh
npx lockgate journal run.json
npx lockgate journal run.json --html run.html
```

The first prints the journal the way `consoleReporter` prints a live run. The
second writes one self-contained page: the script with line numbers and every
event on a timeline, with its time and the full event. The page loads nothing
from the network.

Journals hold tool inputs and outputs. Treat the files like logs with user data.
