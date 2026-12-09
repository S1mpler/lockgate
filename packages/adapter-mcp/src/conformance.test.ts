import { describeAdapterConformance } from "@forceps/lockgate-testkit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { mcpServer } from "./mcp-server.js";

describeAdapterConformance(async (code, options) => {
  const client = new Client({ name: "conformance-client", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([mcpServer(code, options).connect(serverSide), client.connect(clientSide)]);
  const { tools } = await client.listTools();
  const listed = tools.find((tool) => tool.name === code.name);

  return {
    toolNames: tools.map((tool) => tool.name),
    async callTool(name, input) {
      const request = { name, arguments: input as Record<string, unknown> };
      const result = (await client.callTool(request)) as CallToolResult;
      const [first] = result.content;
      const text = first?.type === "text" ? first.text : "";
      return result.isError
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
    description: listed?.description ?? "",
    inputSchema: listed?.inputSchema,
    async call(script, { signal } = {}) {
      const request = { name: code.name, arguments: { code: script } };
      const result = (await client.callTool(request, undefined, {
        ...(signal && { signal }),
      })) as CallToolResult;
      const [first] = result.content;
      const text = first?.type === "text" ? first.text : "";
      return result.isError
        ? { kind: "error", message: text }
        : { kind: "value", value: JSON.parse(text) };
    },
    close: () => client.close(),
  };
});
