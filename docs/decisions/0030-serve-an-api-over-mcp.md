# 0030. Serve an existing API to agents: OpenAPI source, MCP over HTTP with OAuth, scopes in the policy

Status: accepted
Date: 2026-12-09

## Context

Most SaaS products have a REST API with an OpenAPI document, not an MCP server.
To reach agents they write an MCP server by hand, one tool per endpoint, and
the model then calls the tools one at a time. lockgate already solves the second
part. The first part, and the hosting, were left to the host:

- No source read an OpenAPI document, so every endpoint was a hand-written tool.
- `mcpServer` returned an SDK `Server`. Serving it over HTTP, and checking the
  OAuth token that the MCP authorization specification asks for, was the
  host's work.
- A token's scopes had no place in the policy except a `when` condition the
  host wrote for every rule.

## Decision

- **A new package, `@forceps/lockgate-source-openapi`.** `openapi(spec, options)`
  is a `ToolSource` with one tool per operation of an OpenAPI 3.0 or 3.1
  document. No runtime dependency: it reads JSON, and the host parses YAML.
  Swagger 2.0 is refused with a message.
- **Names come from `operationId`,** camelCased, or from the method and path.
  The script passes every parameter by name and the JSON body as `body`. Local
  `$ref`s are inlined so each tool's types stand alone; a recursive schema is
  cut at its second visit instead of failing.
- **Operations lockgate cannot call are left out with a warning,** not an error:
  a body that is not JSON, a required cookie, a parameter named `body` next to a
  body. One odd endpoint must not stop a large API from loading.
- **Effects: the host, then the document, then the method.** Unlike MCP tool
  hints, which come from a server someone else runs, an OpenAPI document
  usually describes the host's own API, and RFC 9110 defines GET as safe. So
  `trustSpec` defaults to true, and the effect is recorded as `hinted`.
  `x-lockgate-effects` on an operation overrides the method. A host that does
  not control the document passes `trustSpec: false`, and every undeclared
  operation is a write. DELETE counts as destructive, so the default policy
  refuses it until the host allows it.
- **`headers` can be a function of the call,** with the host context, so each
  user's own token reaches the API and the API's permission checks still apply.
  The script never sees the headers.
- **`mcpHttpHandler(code, options)` in `adapter-mcp`** is a Node request handler
  for Streamable HTTP. It is stateless: each request gets its own server, so no
  session store and no sticky sessions.
- **With `auth`, the handler is an OAuth 2.1 resource server.** It publishes
  the protected resource metadata (RFC 9728) at both well-known paths, and
  answers `401` with a `WWW-Authenticate` header that points to it for a missing,
  rejected, expired or wrong-audience token, and `403 insufficient_scope` for a
  token without the `requiredScopes`. `verifyToken` is the host's: lockgate does
  not pick a JWT library or an identity provider. A verifier that throws counts
  as a rejection.
- **`requireScopes` in core** maps tool patterns and effects to scopes. It fails
  closed: a call no entry covers is refused. When the caller holds every scope
  it returns no verdict, so scopes gate the calls and the rules after them still
  decide allow, ask or deny. It lives in core because scopes are not only
  MCP's: any host with an OAuth token can use it.
- **`McpServerOptions.context` receives `authInfo` typed as the SDK's
  `AuthInfo`** instead of `unknown`.

## Consequences

- A product with an OpenAPI document can serve its API to any MCP client in
  about forty lines, with types, a policy on every call and OAuth.
- `source-openapi` arrives in v0.3 as planned. `executor-*` packages of v0.3 are
  still open.
- Large APIs need search mode; the package README says so. `include` loads a
  part of an API.
- Not done: form and multipart bodies, cookies, external `$ref`s, YAML. Each
  is a warning or an error that names it, so a host knows what to do.
- `"ask-client"` approval over the stateless handler relies on the client
  keeping the request's stream open while it answers the elicitation. It is not
  covered by a test yet.
