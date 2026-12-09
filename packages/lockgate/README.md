<p align="center"><img src="https://raw.githubusercontent.com/S1mpler/lockgate/main/assets/brand/png/icon/lockgate-icon-black-128.png" alt="" width="72"></p>

# lockgate

One install for the common setup. It re-exports the scoped packages:

| Import                   | From                              |
| ------------------------ | --------------------------------- |
| `lockgate`               | `@lockgate/core`                  |
| `lockgate/compiler`      | `@lockgate/compiler`              |
| `lockgate/quickjs`       | `@lockgate/executor-quickjs`      |
| `lockgate/mcp`           | `@lockgate/source-mcp`            |
| `lockgate/ai-sdk`        | `@lockgate/adapter-ai-sdk`        |
| `lockgate/mcp-server`    | `@lockgate/adapter-mcp`           |
| `lockgate/anthropic`     | `@lockgate/adapter-anthropic`     |
| `lockgate/openai`        | `@lockgate/adapter-openai`        |
| `lockgate/openai-agents` | `@lockgate/adapter-openai-agents` |
| `lockgate/langchain`     | `@lockgate/adapter-langchain`     |

Install the scoped packages directly if you want only some of them.

`codeMode` from this package uses the TypeScript compiler by default. With
`@lockgate/core` alone, the default is plain JavaScript.
