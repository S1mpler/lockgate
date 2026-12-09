# 0008. Standard Schema at the edge, JSON Schema inside

Status: accepted
Date: 2026-12-09

## Context

The proposal left the internal schema type open and planned a `source-zod`
package. Zod, Valibot and ArkType all implement Standard Schema and can produce
JSON Schema. MCP and OpenAPI already use JSON Schema, and type generation reads it.

## Decision

- `ToolDescriptor.input` and `output` are JSON Schema.
- `defineTool` in core accepts any Standard Schema for tools written in code. It
  validates input with the schema and stores its JSON Schema form.
- There is no `source-zod` package. Source packages exist only for tools that
  come from outside the code: MCP servers, OpenAPI documents.

## Consequences

- No dependency on Zod anywhere, and no package per schema library.
- A schema library that cannot produce JSON Schema is not supported.
