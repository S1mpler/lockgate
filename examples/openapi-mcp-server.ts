// Serves your existing REST API to agents as one `code` tool over Streamable HTTP, with OAuth.
//
//   API_URL=https://api.example.com OPENAPI_URL=https://api.example.com/openapi.json \
//   AUTH_ISSUER=https://auth.example.com node examples/openapi-mcp-server.ts
//
// Any MCP client that supports OAuth (Claude, Cursor, ...) finds the authorization server
// through /.well-known/oauth-protected-resource, signs the user in, and sends their token.
// The token's scopes decide which operations a script may call; the token itself is forwarded
// to your API, so the API's own permission checks still apply.
import { createServer } from "node:http";
import {
  type CallContext,
  codeMode,
  createRegistry,
  defaultRules,
  requireScopes,
} from "@forceps/lockgate";
import { type AuthInfo, mcpHttpHandler } from "@forceps/lockgate/mcp-server";
import { openapi } from "@forceps/lockgate/openapi";
import { quickjs } from "@forceps/lockgate/quickjs";

const PORT = 3000;
const RESOURCE = `http://localhost:${PORT}/mcp`;
const ISSUER = process.env.AUTH_ISSUER ?? "https://auth.example.com";

/** What every tool call and policy rule knows about the caller. */
interface Caller {
  token: string;
  scopes: string[];
}

const api = openapi<Caller>(process.env.OPENAPI_URL ?? "https://api.example.com/openapi.json", {
  namespace: "shop",
  baseUrl: process.env.API_URL ?? "https://api.example.com",
  // Each user's own token reaches the API. The script never sees it.
  headers: ({ context }: CallContext<Caller>) => ({ authorization: `Bearer ${context.token}` }),
});

const code = codeMode<Caller>({
  registry: await createRegistry([api]),
  sandbox: { executor: quickjs() },
  prompt: { discovery: "search" },
  rules: [
    requireScopes(
      {
        effects: { read: "shop:read", write: "shop:write", destructive: "shop:admin" },
        tools: { "shop.createRefund": "refunds" },
      },
      { granted: (ctx) => ctx.context.scopes },
    ),
    ...defaultRules<Caller>({ askBeforeDestructive: ["shop.deleteOrder"] }),
  ],
});

const handler = mcpHttpHandler(code, {
  name: "shop",
  approve: "ask-client",
  context: ({ authInfo }) => ({ token: authInfo?.token ?? "", scopes: authInfo?.scopes ?? [] }),
  auth: {
    resource: RESOURCE,
    authorizationServers: [ISSUER],
    scopesSupported: ["shop:read", "shop:write", "shop:admin", "refunds"],
    verifyToken: introspect,
  },
});

createServer((request, response) => void handler(request, response)).listen(PORT, () => {
  console.log(`MCP server on ${RESOURCE}`);
});

/** Asks the authorization server about a token (RFC 7662). Use your provider's SDK or a JWT check instead. */
async function introspect(token: string): Promise<AuthInfo | undefined> {
  const response = await fetch(`${ISSUER}/oauth/introspect`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  });
  const claims = (await response.json()) as {
    active: boolean;
    client_id?: string;
    scope?: string;
    exp?: number;
    aud?: string;
  };
  if (!claims.active) return undefined;
  return {
    token,
    clientId: claims.client_id ?? "unknown",
    scopes: claims.scope?.split(" ") ?? [],
    ...(claims.exp !== undefined && { expiresAt: claims.exp }),
    ...(claims.aud !== undefined && { resource: new URL(claims.aud) }),
  };
}
