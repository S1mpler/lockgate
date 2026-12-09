---
"@forceps/lockgate-source-mcp": minor
---

`mcp()` can pin tools. `source.pins()` returns a SHA-256 hash of each tool's name, title, description, schemas and annotations. Pass the saved hashes as `pins`, and a tool loads only if it is unchanged: a changed tool or a new tool with no pin does not load, and `onWarning` says which and why.
