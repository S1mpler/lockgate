import { defineTool } from "@forceps/lockgate";
import { z } from "zod";

/** Who is signed in to the support desk. It reaches the tools as host context, never the sandbox. */
export interface SupportAgent {
  name: string;
}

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

const refunds: Array<{ orderId: string; amount: number; reason: string; by: string }> = [];

/**
 * The tools of a small online shop. The model never calls them one by one:
 * it writes a script against them, and lockgate runs the script in a sandbox.
 * `effects` is what the policy decides by: reads run, writes ask, destructive is refused.
 */
export const shopTools = [
  defineTool({
    name: "shop.findCustomers",
    description: "Find customers whose name contains the query, ignoring case.",
    effects: "read",
    input: z.object({ query: z.string() }),
    output: z.array(customer),
    invoke: ({ query }) =>
      customers.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())),
  }),
  defineTool({
    name: "shop.listOrders",
    description: "List the orders of one customer.",
    effects: "read",
    input: z.object({ customerId: z.string() }),
    output: z.array(order),
    invoke: ({ customerId }) => orders.filter((item) => item.customerId === customerId),
  }),
  defineTool({
    name: "shop.refundOrder",
    description: "Refund an order in full and mark it refunded.",
    effects: "write",
    input: z.object({ orderId: z.string(), reason: z.string() }),
    output: z.object({ orderId: z.string(), refunded: z.number(), by: z.string() }),
    invoke: ({ orderId, reason }, call) => {
      const found = orders.find((item) => item.id === orderId);
      if (found === undefined) throw new Error(`No order "${orderId}".`);
      if (found.status === "refunded") throw new Error(`Order "${orderId}" is already refunded.`);
      const by = (call.context as SupportAgent).name;
      found.status = "refunded";
      refunds.push({ orderId, amount: found.total, reason, by });
      return { orderId, refunded: found.total, by };
    },
  }),
  defineTool({
    name: "shop.deleteCustomer",
    description: "Delete a customer and all of their orders.",
    effects: "destructive",
    input: z.object({ customerId: z.string() }),
    invoke: () => {
      throw new Error("The default policy refuses this tool before it runs.");
    },
  }),
];
