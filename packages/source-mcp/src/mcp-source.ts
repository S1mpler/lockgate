import type { JSONSchema, ToolDescriptor, ToolSource } from "@forceps/lockgate-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { outputOf } from "./call-result.js";
import { type EffectOptions, effectsOf } from "./effects.js";
import { identifierFrom, scriptNameFor } from "./script-name.js";

export interface McpOptions extends EffectOptions {
  /** The namespace scripts call the tools under. Defaults to the server's own name. */
  namespace?: string;
  /** Sent with every request to a server given by URL, for example an Authorization header. */
  headers?: Record<string, string>;
}

export interface McpSource extends ToolSource {
  /** Closes the connection to the server. */
  close(): Promise<void>;
}

const CLIENT_INFO = { name: "lockgate", version: "0.1.0" };

/**
 * Tools from an MCP server. Pass the URL of a Streamable HTTP server,
 * or any transport from the MCP SDK (stdio, WebSocket, in-memory).
 */
export function mcp(server: string | URL | Transport, options: McpOptions = {}): McpSource {
  const client = new Client(CLIENT_INFO);
  let connecting: Promise<void> | undefined;
  const connected = () => {
    connecting ??= client.connect(transportTo(server, options));
    return connecting;
  };

  return {
    name: options.namespace ?? describe(server),
    async load() {
      await connected();
      const namespace = options.namespace ?? serverNameOf(client);
      const tools = await listAllTools(client);
      return tools.map((tool) => descriptorOf(tool, namespace, client, options));
    },
    close: () => client.close(),
  };
}

function transportTo(server: string | URL | Transport, options: McpOptions): Transport {
  if (typeof server !== "string" && !(server instanceof URL)) return server;
  return new StreamableHTTPClientTransport(new URL(server), {
    ...(options.headers && { requestInit: { headers: options.headers } }),
  });
}

function describe(server: string | URL | Transport): string {
  return typeof server === "string" || server instanceof URL ? String(server) : "mcp";
}

function serverNameOf(client: Client): string {
  const name = client.getServerVersion()?.name;
  if (name === undefined) {
    throw new Error("The MCP server did not give its name. Pass a `namespace` for its tools.");
  }
  return identifierFrom(name);
}

async function listAllTools(client: Client): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor });
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return tools;
}

function descriptorOf(
  tool: Tool,
  namespace: string,
  client: Client,
  options: McpOptions,
): ToolDescriptor {
  return {
    name: scriptNameFor(namespace, tool.name),
    description: tool.description ?? tool.title ?? "",
    input: tool.inputSchema as JSONSchema,
    ...(tool.outputSchema && {
      output: tool.outputSchema as JSONSchema,
      outputSource: "declared" as const,
    }),
    ...effectsOf(tool, options),
    async invoke(input, { signal }) {
      const result = await client.callTool(
        { name: tool.name, arguments: input as Record<string, unknown> },
        undefined,
        { signal },
      );
      return outputOf(result as CallToolResult);
    },
  };
}
