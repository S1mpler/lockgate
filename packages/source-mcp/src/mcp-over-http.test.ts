import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { type McpSource, mcp } from "./mcp-source.js";

function pingServer(): McpServer {
  const server = new McpServer({ name: "status", version: "1.0.0" });
  server.registerTool("ping", { inputSchema: {} }, async () => ({
    content: [{ type: "text", text: "pong" }],
  }));
  return server;
}

/** A stateless MCP server over HTTP that remembers the Authorization headers it saw. */
async function listen(seenAuthorization: Array<string | undefined>): Promise<Server> {
  const http = createServer(async (request, response) => {
    seenAuthorization.push(request.headers.authorization);
    const transport = new StreamableHTTPServerTransport();
    response.on("close", () => transport.close());
    await pingServer().connect(transport);
    await transport.handleRequest(request, response);
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  return http;
}

describe("mcp() with a URL", () => {
  let http: Server | undefined;
  let source: McpSource | undefined;

  afterEach(async () => {
    await source?.close();
    http?.close();
  });

  it("connects over HTTP and sends the host's headers with every request", async () => {
    const seenAuthorization: Array<string | undefined> = [];
    http = await listen(seenAuthorization);
    const { port } = http.address() as AddressInfo;

    source = mcp(`http://127.0.0.1:${port}/mcp`, {
      headers: { Authorization: "Bearer test-token" },
    });
    const [ping] = await source.load();
    const output = await ping?.invoke(
      {},
      {
        runId: "run",
        callId: "call-1",
        idempotencyKey: "run/call-1",
        signal: new AbortController().signal,
        context: undefined,
      },
    );

    expect(ping?.name).toBe("status.ping");
    expect(output).toBe("pong");
    expect(seenAuthorization.length).toBeGreaterThan(1);
    expect(new Set(seenAuthorization)).toEqual(new Set(["Bearer test-token"]));
  });
});
