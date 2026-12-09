import { defineTool, type ToolDescriptor } from "@forceps/lockgate";
import { z } from "zod";

export interface Invoice {
  id: string;
  customerId: string;
  amount: number;
  status: "open" | "overdue" | "paid";
  issuedOn: string;
}

/** The same random numbers on every run, so the results can be compared. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

const random = seededRandom(42);
const STATUSES = ["open", "overdue", "paid", "paid"] as const;

export const CUSTOMERS = Array.from({ length: 60 }, (_, index) => ({
  id: `cus-${String(index + 1).padStart(3, "0")}`,
  name: `Customer ${index + 1}`,
  email: `billing@customer-${index + 1}.example`,
}));

export const INVOICES: Invoice[] = CUSTOMERS.flatMap((customer) =>
  Array.from({ length: 3 + Math.floor(random() * 4) }, (_, index) => ({
    id: `${customer.id}-inv-${index + 1}`,
    customerId: customer.id,
    amount: Math.round(500 + random() * 6_000),
    status: STATUSES[Math.floor(random() * STATUSES.length)] ?? "paid",
    issuedOn: `2026-${String(1 + Math.floor(random() * 12)).padStart(2, "0")}-15`,
  })),
);

const invoice = z.object({
  id: z.string(),
  customerId: z.string(),
  amount: z.number(),
  status: z.enum(["open", "overdue", "paid"]),
  issuedOn: z.string(),
});

/** The billing API of the examples, with 60 customers and their invoices. */
export const billingTools: ToolDescriptor[] = [
  defineTool({
    name: "billing.listCustomers",
    description: "List every customer.",
    effects: "read",
    input: z.object({}),
    output: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
    invoke: () => CUSTOMERS,
  }),
  defineTool({
    name: "billing.listInvoices",
    description: "List the invoices of one customer.",
    effects: "read",
    input: z.object({ customerId: z.string() }),
    output: z.array(invoice),
    invoke: ({ customerId }) => INVOICES.filter((item) => item.customerId === customerId),
  }),
  defineTool({
    name: "billing.sendReminder",
    description: "Email a payment reminder to a customer about the given invoices.",
    effects: "write",
    input: z.object({ customerId: z.string(), invoiceIds: z.array(z.string()) }),
    output: z.object({ sent: z.boolean() }),
    invoke: () => ({ sent: true }),
  }),
];
