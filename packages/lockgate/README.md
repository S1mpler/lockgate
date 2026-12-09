# lockgate

One install for the common setup. It re-exports the scoped packages:

| Import              | From                         |
| ------------------- | ---------------------------- |
| `lockgate`          | `@lockgate/core`             |
| `lockgate/compiler` | `@lockgate/compiler`         |
| `lockgate/quickjs`  | `@lockgate/executor-quickjs` |
| `lockgate/mcp`      | `@lockgate/source-mcp`       |
| `lockgate/ai-sdk`   | `@lockgate/adapter-ai-sdk`   |

Install the scoped packages directly if you want only some of them.

Not implemented yet. See the [roadmap](../../docs/roadmap.md).
