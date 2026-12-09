import { readFileSync } from "node:fs";
import type { JSONSchema, ToolDescriptor, ToolSource } from "@forceps/lockgate-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { outputOf } from "./call-result.js";
import { type EffectOptions, effectsOf, type ToolEffects } from "./effects.js";
import { loadWarnings } from "./load-warnings.js";
import { identifierFrom, scriptNameFor } from "./script-name.js";

export interface McpOptions extends EffectOptions {
  /** The namespace scripts call the tools under. Defaults to the server's own name. */
  namespace?: string;
  /**
   * Labels for the output of every tool of this server, for data-flow rules. Give
   * `["untrusted"]` to a server whose tools return text anyone can write: issues, emails, web pages.
   */
  labels?: readonly string[];
  /** Sent with every request to a server given by URL, for example an Authorization header. */
  headers?: Record<string, string>;
  /**
   * Receives what the host should fix after the tools load: names in `effects` the server
   * does not have, and tools whose effect nobody declared. Defaults to `console.warn`.
   * Pass `() => {}` to silence it.
   */
  onWarning?: (message: string) => void;
}

export interface McpSource extends ToolSource {
  /** Closes the connection to the server. */
  close(): Promise<void>;
}

const CLIENT_INFO = { name: "lockgate", version: packageVersion() };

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
      const tools = (await listAllTools(client)).map((tool) => ({
        ...tool,
        ...effectsOf(tool, options),
      }));
      const warn = options.onWarning ?? warnOnConsole;
      for (const warning of loadWarnings(`MCP server "${namespace}"`, tools, options)) {
        warn(warning);
      }
      return tools.map((tool) => ({
        ...descriptorOf(tool, namespace, client),
        ...(options.labels && { labels: options.labels }),
      }));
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

function descriptorOf(tool: Tool & ToolEffects, namespace: string, client: Client): ToolDescriptor {
  return {
    name: scriptNameFor(namespace, tool.name),
    description: tool.description ?? tool.title ?? "",
    input: tool.inputSchema as JSONSchema,
    ...(tool.outputSchema && {
      output: tool.outputSchema as JSONSchema,
      outputSource: "declared" as const,
    }),
    effects: tool.effects,
    effectsSource: tool.effectsSource,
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

function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return String(manifest.version);
}

function warnOnConsole(message: string): void {
  // biome-ignore lint/suspicious/noConsole: a host that passes no onWarning reads warnings on the console
  console.warn(`[lockgate] ${message}`);
}
