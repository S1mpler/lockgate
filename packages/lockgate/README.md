<p align="center"><img src="https://raw.githubusercontent.com/S1mpler/lockgate/main/assets/brand/png/icon/lockgate-icon-black-128.png" alt="" width="72"></p>

# lockgate

One install for the common setup. It re-exports the scoped packages:

| Import                            | From                                      |
| --------------------------------- | ----------------------------------------- |
| `@forceps/lockgate`               | `@forceps/lockgate-core`                  |
| `@forceps/lockgate/compiler`      | `@forceps/lockgate-compiler`              |
| `@forceps/lockgate/quickjs`       | `@forceps/lockgate-executor-quickjs`      |
| `@forceps/lockgate/mcp`           | `@forceps/lockgate-source-mcp`            |
| `@forceps/lockgate/ai-sdk`        | `@forceps/lockgate-adapter-ai-sdk`        |
| `@forceps/lockgate/mcp-server`    | `@forceps/lockgate-adapter-mcp`           |
| `@forceps/lockgate/anthropic`     | `@forceps/lockgate-adapter-anthropic`     |
| `@forceps/lockgate/openai`        | `@forceps/lockgate-adapter-openai`        |
| `@forceps/lockgate/openai-agents` | `@forceps/lockgate-adapter-openai-agents` |
| `@forceps/lockgate/langchain`     | `@forceps/lockgate-adapter-langchain`     |

Install the scoped packages directly if you want only some of them.

`codeMode` from this package uses the TypeScript compiler by default. With
`@forceps/lockgate-core` alone, the default is plain JavaScript.
