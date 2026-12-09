---
"@forceps/lockgate-source-mcp": minor
"@forceps/lockgate-adapter-mcp": patch
---

`mcp()` warns after the tools load: about the tools that count as `write` because nobody declared their effect, and about names in `effects` that the server does not have. The warnings go to `onWarning`, which defaults to `console.warn`. The MCP client and server now report the package's real version instead of a hard-coded `0.1.0`.
