---
"@forceps/lockgate-source-openapi": minor
"@forceps/lockgate-adapter-mcp": minor
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
---

Serve an existing API to agents. The new `@forceps/lockgate-source-openapi` turns an OpenAPI 3.0 or 3.1 document into one typed tool per operation, with effects from the host, `x-lockgate-effects` or the HTTP method, and headers that can carry each user's own token. `mcpHttpHandler` serves the code tool over stateless Streamable HTTP and, with `auth`, acts as an OAuth 2.1 resource server: protected resource metadata, `401` and `403` answers with `WWW-Authenticate`, and the checked token in `context`. `requireScopes` in core lets a token's scopes decide which tools a script may call, and fails closed. `@forceps/lockgate/openapi` re-exports the new package.
