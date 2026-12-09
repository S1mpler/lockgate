// The MCP server your project already has. lockgate does not change it: it is a plain
// MCP server over stdio, with the same shop and data as the other examples.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const customer = z.object({ id: z.string(), name: z.string(), email: z.string() });
const order = z.object({
  id: z.string(),
  customerId: z.string(),
  total: z.number(),
  status: z.enum(["shipped", "delivered", "refunded"]),
  issue: z.enum(["none", "damaged", "late"]),
});

const customers: Array<z.infer<typeof customer>> = [
  { id: "c-1", name: "Acme Corp", email: "billing@acme.example" },
  { id: "c-2", name: "Globex", email: "ap@globex.example" },
  { id: "c-3", name: "Initech", email: "finance@initech.example" },
];

const orders: Array<z.infer<typeof order>> = [
  { id: "o-101", customerId: "c-1", total: 240, status: "delivered", issue: "none" },
  { id: "o-102", customerId: "c-2", total: 1_200, status: "delivered", issue: "damaged" },
  { id: "o-103", customerId: "c-2", total: 80, status: "delivered", issue: "damaged" },
  { id: "o-104", customerId: "c-2", total: 560, status: "shipped", issue: "none" },
  { id: "o-105", customerId: "c-3", total: 3_000, status: "delivered", issue: "late" },
];

const server = new McpServer({ name: "shop", version: "1.0.0" });

server.registerTool(
  "find-customers",
  {
    description: "Find customers whose name contains the query, ignoring case.",
    inputSchema: { query: z.string() },
    outputSchema: { customers: z.array(customer) },
    annotations: { readOnlyHint: true },
  },
  ({ query }) =>
    result({
      customers: customers.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())),
    }),
);

server.registerTool(
  "list-orders",
  {
    description: "List the orders of one customer, with total, status and any reported issue.",
    inputSchema: { customerId: z.string() },
    outputSchema: { orders: z.array(order) },
    annotations: { readOnlyHint: true },
  },
  ({ customerId }) => result({ orders: orders.filter((item) => item.customerId === customerId) }),
);

server.registerTool(
  "refund-order",
  {
    description: "Refund an order in full and mark it refunded.",
    inputSchema: { orderId: z.string(), reason: z.string() },
    outputSchema: { orderId: z.string(), refunded: z.number() },
  },
  ({ orderId }) => {
    const found = orders.find((item) => item.id === orderId);
    if (found === undefined) return error(`No order "${orderId}".`);
    if (found.status === "refunded") return error(`Order "${orderId}" is already refunded.`);
    found.status = "refunded";
    return result({ orderId, refunded: found.total });
  },
);

server.registerTool(
  "delete-customer",
  {
    description: "Delete a customer and all of their orders.",
    inputSchema: { customerId: z.string() },
    outputSchema: { deleted: z.string() },
    annotations: { destructiveHint: true },
  },
  ({ customerId }) => result({ deleted: customerId }),
);

// With an output schema, lockgate types each tool's result in the API the model writes against.
function result<Value extends Record<string, unknown>>(value: Value) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function error(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

await server.connect(new StdioServerTransport());
