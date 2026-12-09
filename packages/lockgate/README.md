<p align="center"><img src="https://raw.githubusercontent.com/S1mpler/lockgate/main/assets/brand/png/icon/lockgate-icon-black-128.png" alt="" width="72"></p>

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

`codeMode` from this package uses the TypeScript compiler by default. With
`@lockgate/core` alone, the default is plain JavaScript.

`lockgate/mcp` and `lockgate/ai-sdk` are empty for now. See the
[roadmap](../../docs/roadmap.md).
