// Serves the code tool over stdio to any MCP client. Needs no key: the client brings the model.
//
//   claude mcp add billing -- node /absolute/path/to/examples/mcp-server.ts
//
// The client's user approves each write through MCP elicitation.
import { codeMode, createRegistry, defaultPolicy } from "@forceps/lockgate";
import { mcpServer } from "@forceps/lockgate/mcp-server";
import { quickjs } from "@forceps/lockgate/quickjs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { billingTools } from "./shared/billing.ts";

const code = codeMode({
  registry: await createRegistry(billingTools),
  executor: quickjs(),
  policy: defaultPolicy(),
});

// stdout belongs to the MCP protocol, so this example prints nothing.
await mcpServer(code, { name: "billing", approve: "ask-client" }).connect(
  new StdioServerTransport(),
);
