import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import {
  type Approve,
  type CodeTool,
  codeMode,
  consoleReporter,
  createRegistry,
  defaultPolicy,
  defineTool,
} from "@forceps/lockgate";
import { quickjs } from "@forceps/lockgate/quickjs";
import { z } from "zod";

/** The question every example asks. It needs several reads, some filtering and one write per customer. */
export const QUESTION =
  "Which customers owe more than 5,000 in overdue invoices? Send each of them one reminder that lists those invoices.";

const CUSTOMERS = [
  { id: "acme", name: "Acme Corp" },
  { id: "globex", name: "Globex" },
  { id: "initech", name: "Initech" },
  { id: "umbrella", name: "Umbrella" },
];

const INVOICES = [
  { id: "inv-1", customerId: "acme", amount: 4_000, status: "overdue" },
  { id: "inv-2", customerId: "acme", amount: 3_500, status: "overdue" },
  { id: "inv-3", customerId: "globex", amount: 900, status: "overdue" },
  { id: "inv-4", customerId: "initech", amount: 12_000, status: "overdue" },
  { id: "inv-5", customerId: "umbrella", amount: 8_000, status: "paid" },
] as const;

const invoice = z.object({
  id: z.string(),
  customerId: z.string(),
  amount: z.number(),
  status: z.enum(["open", "overdue", "paid"]),
});

/** A small billing API, kept in memory so the examples need nothing but a model. */
export const billingTools = [
  defineTool({
    name: "billing.listCustomers",
    description: "List every customer.",
    effects: "read",
    input: z.object({}),
    output: z.array(z.object({ id: z.string(), name: z.string() })),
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

/** The code tool every example gives its model. It prints each step of a run as it happens. */
export async function billingCodeTool(): Promise<CodeTool> {
  return codeMode({
    registry: await createRegistry(billingTools),
    executor: quickjs(),
    policy: defaultPolicy(),
    onEvent: consoleReporter(),
  });
}

/** Asks in the terminal before a tool that makes changes runs. */
export const approveInTerminal: Approve = async (pending) => {
  const terminal = createInterface({ input: stdin, output: stdout });
  const reply = await terminal.question(
    `\n${pending.prompt}\n${pending.tool} ${JSON.stringify(pending.input)}\n[y/N] `,
  );
  terminal.close();
  return reply.trim().toLowerCase() === "y"
    ? { kind: "allow" }
    : { kind: "deny", reason: "The person at the terminal said no." };
};
