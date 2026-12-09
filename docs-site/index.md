---
layout: home

hero:
  name: lockgate
  text: Code Mode for the agent you already have
  tagline: One typed code tool instead of hundreds of tool schemas. The model writes a script, a sandbox runs it, a policy checks every tool call, and only the answer comes back.
  image:
    light: /brand/lockgate-mark-black.svg
    dark: /brand/lockgate-mark-white.svg
    alt: lockgate
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: What is lockgate?
      link: /guide/introduction
    - theme: alt
      text: API reference
      link: /api/

features:
  - icon: "{ }"
    title: A lean context
    details: Your tools become one compact TypeScript API. The model sees types, not a JSON schema per tool.
    link: /guide/tools
  - icon: "▶"
    title: No round trips
    details: Loops, filters and joins run in the sandbox. Only the script's final value enters the model's context.
    link: /guide/sandbox
  - icon: "✓"
    title: Every call checked
    details: A policy allows, asks or denies each tool call. Runs pause for a human and resume where they stopped.
    link: /guide/policies
  - icon: "⇄"
    title: Any framework
    details: Adapters for the Vercel AI SDK, Anthropic, OpenAI, OpenAI Agents, LangChain and any MCP client.
    link: /guide/adapters
  - icon: "⧉"
    title: MCP servers as typed functions
    details: Load the tools of any MCP server. Tokens stay in your process; the script never sees them.
    link: /guide/mcp
  - icon: "≡"
    title: A journal of every run
    details: Code, tool calls, policy decisions and results are events you can log, audit and replay.
    link: /guide/events
  - icon: "⌕"
    title: Large APIs, small prompt
    details: Search mode shows only the namespaces and a search function. With 158 tools a task costs about 2,000 input tokens.
    link: /guide/search-mode
  - icon: "→"
    title: One call or a script
    details: Direct tools sit next to the code tool. The model makes one call for a lookup and writes code for the rest.
    link: /guide/direct-tools
  - icon: "⇢"
    title: Serve your API to agents
    details: One typed tool per OpenAPI operation, served over MCP with OAuth. Each user's token decides what a script may call.
    link: /guide/serve-your-api
  - icon: "☰"
    title: Approve the plan once
    details: A dry run lists every change a script would make. A person approves the plan, and the run makes exactly those changes.
    link: /guide/policies#dry-runs-and-approved-plans
---
