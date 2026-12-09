# Serve your API to agents

Most products have a REST API with an OpenAPI document, not an MCP server.
lockgate turns that API into an MCP server with one tool, `code`. Any MCP client
(Claude, Cursor, an agent framework) can use it, and every call still passes
your policy.

Three pieces do it:

- [`openapi()`](/packages/source-openapi) makes one typed tool per operation.
- [`mcpHttpHandler()`](/packages/adapter-mcp) serves the code tool over
  Streamable HTTP and checks the OAuth token of each request.
- [`requireScopes()`](/packages/core) lets the token's scopes decide which tools
  a script may call.

```ts
import { createServer } from "node:http";
import { codeMode, createRegistry, defaultPolicy, requireScopes } from "@forceps/lockgate";
import { mcpHttpHandler } from "@forceps/lockgate/mcp-server";
import { openapi } from "@forceps/lockgate/openapi";
import { quickjs } from "@forceps/lockgate/quickjs";

interface Caller {
  token: string;
  scopes: string[];
}

const api = openapi<Caller>("https://api.example.com/openapi.json", {
  namespace: "shop",
  headers: ({ context }) => ({ authorization: `Bearer ${context.token}` }),
});

const code = codeMode<Caller>({
  registry: await createRegistry([api]),
  executor: quickjs(),
  api: "search",
  policy: [
    requireScopes(
      {
        effects: { read: "shop:read", write: "shop:write" },
        tools: { "shop.createRefund": "refunds" },
      },
      { granted: (ctx) => ctx.context.scopes },
    ),
    ...defaultPolicy<Caller>(),
  ],
});

const handler = mcpHttpHandler(code, {
  approve: "ask-client",
  context: ({ authInfo }) => ({ token: authInfo?.token ?? "", scopes: authInfo?.scopes ?? [] }),
  auth: {
    resource: "https://mcp.example.com/mcp",
    authorizationServers: ["https://auth.example.com"],
    verifyToken: async (token) => checkWithYourAuthServer(token),
  },
});

createServer((request, response) => void handler(request, response)).listen(3000);
```

## What happens on a request

1. A client without a token gets `401` with a `WWW-Authenticate` header that
   points to `/.well-known/oauth-protected-resource`. The client reads the
   authorization server from there, signs the user in and comes back with a
   token. This is the flow of the MCP authorization specification.
2. `verifyToken` checks the token. lockgate then refuses an expired token, a
   token issued for another resource, and a token without the
   `requiredScopes` every request needs (`403 insufficient_scope`).
3. Each request gets its own MCP server, so the handler is stateless and runs
   behind a load balancer without sticky sessions.
4. `context` turns the token into the host context. Your tools and policy rules
   receive it. The sandbox never does.
5. For each tool call in the script, `requireScopes` refuses it when the token
   lacks a scope, and the rules after it decide the rest: reads run, writes ask
   the person at the client, destructive calls are refused.
6. The request reaches your API with the user's own token, so the API's own
   permission checks still apply.

## Scopes

`requireScopes` takes scopes by tool pattern, by effect, or both. A call needs
the scopes of every entry that matches it:

```ts
requireScopes(
  {
    effects: { read: "shop:read", write: "shop:write", destructive: "shop:admin" },
    tools: { "shop.createRefund": "refunds", "shop.admin.*": ["shop:admin", "staff"] },
  },
  { granted: (ctx) => ctx.context.scopes },
);
```

It fails closed: a call that no entry covers is refused. When the caller holds
every scope, the rule has no opinion, so put it first and let the rules after it
allow, ask or deny.

## Without OAuth

Leave out `auth` and the endpoint is open. Put it behind your own
authentication. If your middleware sets `request.auth` to an `AuthInfo`, it
reaches `context` as `authInfo`, the same as a checked OAuth token.
