<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-logo-white.svg">
    <img src="../assets/brand/svg/lockgate-logo-black.svg" alt="lockgate" width="260">
  </picture>
</p>

# Documentation

The documentation site, with guides and the API reference, is at
**[s1mpler.github.io/lockgate/docs](https://s1mpler.github.io/lockgate/docs/)**.
It is built from these files.

| Read this                               | To learn                                                     |
| --------------------------------------- | ------------------------------------------------------------ |
| [Proposal](proposal.md)                 | The problem, how Code Mode works, the design and the risks   |
| [Architecture](architecture.md)         | The stages of a run, the packages and the rules between them |
| [Roadmap](roadmap.md)                   | What is built, what comes next, and the open questions       |
| [Benchmarks](benchmarks.md)             | Tokens and model turns, with and without lockgate            |
| [Examples](../examples)                 | One runnable example per adapter                             |
| [Decision records](decisions/README.md) | Why each larger choice was made                              |
| [Security](../SECURITY.md)              | The rules every executor follows and how to report a problem |
| [Brand](brand.md)                       | The logo files and how to use them                           |

## Packages

| Package                                                                        | Docs                                                                  |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| [`@forceps/lockgate-core`](../packages/core)                                   | Usage, `execute` and `resume`                                         |
| [`@forceps/lockgate-compiler`](../packages/compiler)                           | What the type check catches and what it does not support              |
| [`@forceps/lockgate-executor-quickjs`](../packages/executor-quickjs)           | What a script can do, and the threat model                            |
| [`@forceps/lockgate-source-mcp`](../packages/source-mcp)                       | Servers, names, and why MCP tools ask for approval by default         |
| [`@forceps/lockgate-adapter-ai-sdk`](../packages/adapter-ai-sdk)               | Using the code tool with the Vercel AI SDK, approvals and run logs    |
| [`@forceps/lockgate-adapter-mcp`](../packages/adapter-mcp)                     | Serving the code tool to MCP clients, and approval through the client |
| [`@forceps/lockgate-adapter-anthropic`](../packages/adapter-anthropic)         | Using the code tool with the Anthropic SDK                            |
| [`@forceps/lockgate-adapter-openai`](../packages/adapter-openai)               | Using the code tool with the OpenAI SDK                               |
| [`@forceps/lockgate-adapter-openai-agents`](../packages/adapter-openai-agents) | Using the code tool with the OpenAI Agents SDK                        |
| [`@forceps/lockgate-adapter-langchain`](../packages/adapter-langchain)         | Using the code tool with LangChain.js and LangGraph                   |
| [`@forceps/lockgate-testkit`](../packages/testkit)                             | The conformance tests for an executor of your own                     |

To change the code, read [CONTRIBUTING.md](../CONTRIBUTING.md) and
[AGENTS.md](../AGENTS.md).
