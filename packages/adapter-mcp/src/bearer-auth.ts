import type { IncomingMessage } from "node:http";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";

const METADATA_PATH = "/.well-known/oauth-protected-resource";

/**
 * How the server checks the OAuth access token on each request, as the MCP authorization
 * specification describes: the server is an OAuth 2.1 resource server.
 */
export interface BearerAuth {
  /** The URL of this MCP endpoint. Tokens must be issued for it. */
  resource: string | URL;
  /** The issuer URLs of the authorization servers that hand out tokens for this server. */
  authorizationServers: Array<string | URL>;
  /**
   * Checks a token: its signature or introspection, issuer and expiry. Return nothing, or throw,
   * for a token you do not accept. `scopes` of the result reach `context` and policy rules.
   */
  verifyToken(token: string): Promise<AuthInfo | undefined> | AuthInfo | undefined;
  /** Scopes every request needs, whatever tool it calls. */
  requiredScopes?: string[];
  /** Published in the resource metadata so clients know which scopes to ask for. */
  scopesSupported?: string[];
}

/** What a request without a valid token receives. */
export interface Rejection {
  status: 401 | 403;
  headers: Record<string, string>;
  body: { error: string; error_description: string };
}

/** The OAuth protected resource metadata (RFC 9728) clients read to find the authorization server. */
export function resourceMetadata(auth: BearerAuth): Record<string, unknown> {
  return {
    resource: String(auth.resource),
    authorization_servers: auth.authorizationServers.map(String),
    bearer_methods_supported: ["header"],
    ...(auth.scopesSupported && { scopes_supported: auth.scopesSupported }),
  };
}

/** True for both places a client may look for the metadata: with and without the resource's path. */
export function isMetadataRequest(request: IncomingMessage, auth: BearerAuth): boolean {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  return path === METADATA_PATH || path === metadataUrl(auth).pathname;
}

/** The checked token of a request, or the answer that refuses it. Fails closed. */
export async function authenticate(
  request: IncomingMessage,
  auth: BearerAuth,
  now: () => number = Date.now,
): Promise<{ authInfo: AuthInfo } | { rejection: Rejection }> {
  const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? "")?.[1]?.trim();
  if (!token) return reject(auth, 401, "invalid_request", "This server needs a bearer token.");

  const authInfo = await verified(auth, token);
  if (authInfo === undefined) return reject(auth, 401, "invalid_token", "The token is not valid.");
  if (authInfo.expiresAt !== undefined && authInfo.expiresAt * 1000 <= now()) {
    return reject(auth, 401, "invalid_token", "The token has expired.");
  }
  if (authInfo.resource !== undefined && !sameResource(authInfo.resource, auth.resource)) {
    return reject(
      auth,
      401,
      "invalid_token",
      `The token is for ${authInfo.resource}, not this server.`,
    );
  }
  const missing = (auth.requiredScopes ?? []).filter((scope) => !authInfo.scopes.includes(scope));
  if (missing.length > 0) {
    return reject(
      auth,
      403,
      "insufficient_scope",
      `The token needs the scopes: ${missing.join(" ")}.`,
      missing,
    );
  }
  return { authInfo };
}

async function verified(auth: BearerAuth, token: string): Promise<AuthInfo | undefined> {
  try {
    return (await auth.verifyToken(token)) ?? undefined;
  } catch {
    return undefined;
  }
}

function reject(
  auth: BearerAuth,
  status: Rejection["status"],
  error: string,
  description: string,
  scopes?: string[],
): { rejection: Rejection } {
  const parameters = [
    `error="${error}"`,
    `error_description="${description.replaceAll('"', "'")}"`,
    ...(scopes ? [`scope="${scopes.join(" ")}"`] : []),
    `resource_metadata="${metadataUrl(auth)}"`,
  ];
  return {
    rejection: {
      status,
      headers: { "www-authenticate": `Bearer ${parameters.join(", ")}` },
      body: { error, error_description: description },
    },
  };
}

/** RFC 9728: the well-known path goes between the host and the resource's own path. */
function metadataUrl(auth: BearerAuth): URL {
  const resource = new URL(auth.resource);
  const path = resource.pathname === "/" ? "" : resource.pathname.replace(/\/$/, "");
  return new URL(`${METADATA_PATH}${path}`, resource.origin);
}

function sameResource(a: string | URL, b: string | URL): boolean {
  const normalized = (url: string | URL) => {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href.replace(/\/$/, "");
  };
  return normalized(a) === normalized(b);
}
