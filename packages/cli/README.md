# @forceps/lockgate-cli

See what the model sees, run a script without a model, and read stored journals.

```sh
npm install --save-dev @forceps/lockgate-cli
```

The CLI loads a module of yours that exports the code tool, as `default` or as
`code`: the result of `codeMode`, or a function that returns it.

```ts
// lockgate.config.ts
export default codeMode({ registry, executor: quickjs(), policy });
```

TypeScript modules need Node 23.6 or later, or a loader such as `tsx`.

## See what the model sees

```sh
npx lockgate typings lockgate.config.ts
```

Prints the code tool's prompt and the generated `.d.ts`, with their size in
characters and a rough count of tokens. Use it to compare the full API with
[search mode](https://s1mpler.github.io/lockgate/docs/guide/search-mode).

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
