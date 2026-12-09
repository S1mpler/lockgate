import type { IncomingMessage, ServerResponse } from "node:http";
import type { CodeTool } from "@forceps/lockgate-core";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  authenticate,
  type BearerAuth,
  isMetadataRequest,
  resourceMetadata,
} from "./bearer-auth.js";
import { type McpServerOptions, mcpServer } from "./mcp-server.js";

export interface McpHttpOptions<HostContext = unknown> extends McpServerOptions<HostContext> {
  /**
   * Requires an OAuth access token on every request and publishes where clients get one.
   * Without it the endpoint is open: put it behind your own authentication.
   */
  auth?: BearerAuth;
}

/** A Node HTTP handler. Works with `node:http`, Express, Fastify's raw request, and the like. */
export type McpHttpHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

/**
 * Serves lockgate's code tool over Streamable HTTP, statelessly: every request gets its own
 * MCP server, so the handler scales across processes without sticky sessions.
 * With `auth`, the token's `AuthInfo` reaches `context`, so policy rules can decide by its scopes.
 */
export function mcpHttpHandler<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: McpHttpOptions<HostContext> = {},
): McpHttpHandler {
  const { auth, ...serverOptions } = options;

  return async (request, response) => {
    if (auth !== undefined && request.method === "GET" && isMetadataRequest(request, auth)) {
      return sendJson(response, 200, resourceMetadata(auth));
    }

    const authenticated: IncomingMessage & { auth?: AuthInfo } = request;
    if (auth !== undefined) {
      const result = await authenticate(request, auth);
      if ("rejection" in result) {
        const { status, headers, body } = result.rejection;
        return sendJson(response, status, body, headers);
      }
      authenticated.auth = result.authInfo;
    }

    const server = mcpServer(code, serverOptions);
    // No session id generator: the transport is stateless.
    const transport = new StreamableHTTPServerTransport({});
    response.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(authenticated, response);
  };
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}
