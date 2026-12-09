// Serves the code tool over stdio to any MCP client. Needs no key: the client brings the model.
//
//   claude mcp add billing -- node /absolute/path/to/examples/mcp-server.ts
//
// The client's user approves each write through MCP elicitation.
import { codeTool } from "@forceps/lockgate";
import { mcpServer } from "@forceps/lockgate/mcp-server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { billingTools } from "./shared/billing.ts";

const code = await codeTool({ tools: billingTools });

// stdout belongs to the MCP protocol, so this example prints nothing.
await mcpServer(code, { name: "billing", approve: "ask-client" }).connect(
  new StdioServerTransport(),
);
