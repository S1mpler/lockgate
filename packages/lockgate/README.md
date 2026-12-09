<p align="center"><img src="https://raw.githubusercontent.com/S1mpler/lockgate/main/assets/brand/png/icon/lockgate-icon-black-128.png" alt="" width="72"></p>

# lockgate

One install for the common setup. It re-exports the scoped packages:

| Import                   | From                                      |
| ------------------------ | ----------------------------------------- |
| `lockgate`               | `@forceps/lockgate-core`                  |
| `lockgate/compiler`      | `@forceps/lockgate-compiler`              |
| `lockgate/quickjs`       | `@forceps/lockgate-executor-quickjs`      |
| `lockgate/mcp`           | `@forceps/lockgate-source-mcp`            |
| `lockgate/ai-sdk`        | `@forceps/lockgate-adapter-ai-sdk`        |
| `lockgate/mcp-server`    | `@forceps/lockgate-adapter-mcp`           |
| `lockgate/anthropic`     | `@forceps/lockgate-adapter-anthropic`     |
| `lockgate/openai`        | `@forceps/lockgate-adapter-openai`        |
| `lockgate/openai-agents` | `@forceps/lockgate-adapter-openai-agents` |
| `lockgate/langchain`     | `@forceps/lockgate-adapter-langchain`     |

Install the scoped packages directly if you want only some of them.

`codeMode` from this package uses the TypeScript compiler by default. With
`@forceps/lockgate-core` alone, the default is plain JavaScript.
