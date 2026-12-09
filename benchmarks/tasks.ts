/** One model turn of classic tool calling: the calls the model makes at once. */
export type ToolCalls = Array<{ tool: string; input: Record<string, unknown> }>;

/** Runs one turn of calls against the real tools and returns their outputs. */
export type Turn = (calls: ToolCalls) => Promise<unknown[]>;

export interface Task {
  name: string;
  question: string;
  /**
   * What a perfect agent does with one tool per call. It makes every independent call
   * of a step in the same turn, the best case for classic tool calling.
   */
  classic(turn: Turn): Promise<void>;
  /** What a perfect agent writes for the code tool. */
  script: string;
  /** What it asks `searchTools` in search mode. */
  searchQuery: string;
  /** The one direct call that answers the task, when one call is enough. */
  directCall?: { tool: string; input: Record<string, unknown> };
}

interface Invoice {
  id: string;
  customerId: string;
  amount: number;
  status: string;
  issuedOn: string;
}

const listAllInvoices = async (turn: Turn): Promise<Invoice[]> => {
  const [customers] = (await turn([{ tool: "billing.listCustomers", input: {} }])) as [
    Array<{ id: string }>,
  ];
  const perCustomer = await turn(
    customers.map((customer) => ({
      tool: "billing.listInvoices",
      input: { customerId: customer.id },
    })),
  );
  return (perCustomer as Invoice[][]).flat();
};

export const TASKS: Task[] = [
  {
    name: "Look up one customer's invoices",
    question: "Show me the invoices of customer cus-007.",
    async classic(turn) {
      await turn([{ tool: "billing.listInvoices", input: { customerId: "cus-007" } }]);
    },
    script: `return await codemode.billing.listInvoices({ customerId: "cus-007" });`,
    searchQuery: "invoices",
    directCall: { tool: "billing_listInvoices", input: { customerId: "cus-007" } },
  },
  {
    name: "Remind customers with overdue invoices",
    question:
      "Which customers owe more than 5,000 in overdue invoices? Send each of them one reminder that lists those invoices.",
    async classic(turn) {
      const invoices = await listAllInvoices(turn);
      const overdue = Map.groupBy(
        invoices.filter((invoice) => invoice.status === "overdue"),
        (invoice) => invoice.customerId,
      );
      const owing = [...overdue].filter(([, items]) => sum(items) > 5_000);
      await turn(
        owing.map(([customerId, items]) => ({
          tool: "billing.sendReminder",
          input: { customerId, invoiceIds: items.map((invoice) => invoice.id) },
        })),
      );
    },
    script: `
const customers = await codemode.billing.listCustomers();
const reminded: Array<{ name: string; total: number }> = [];
await Promise.all(customers.map(async (customer) => {
  const invoices = await codemode.billing.listInvoices({ customerId: customer.id });
  const overdue = invoices.filter((invoice) => invoice.status === "overdue");
  const total = overdue.reduce((sum, invoice) => sum + invoice.amount, 0);
  if (total <= 5000) return;
  await codemode.billing.sendReminder({
    customerId: customer.id,
    invoiceIds: overdue.map((invoice) => invoice.id),
  });
  reminded.push({ name: customer.name, total });
}));
return reminded;`,
    searchQuery: "customers invoices reminder",
  },
  {
    name: "Paid revenue per month",
    question: "How much paid revenue did we invoice in each month of 2026?",
    async classic(turn) {
      await listAllInvoices(turn);
    },
    script: `
const customers = await codemode.billing.listCustomers();
const invoices = (await Promise.all(
  customers.map((customer) => codemode.billing.listInvoices({ customerId: customer.id })),
)).flat();
const perMonth: Record<string, number> = {};
for (const invoice of invoices) {
  if (invoice.status !== "paid") continue;
  const month = invoice.issuedOn.slice(0, 7);
  perMonth[month] = (perMonth[month] ?? 0) + invoice.amount;
}
return perMonth;`,
    searchQuery: "customers invoices",
  },
];

function sum(invoices: Invoice[]): number {
  return invoices.reduce((total, invoice) => total + invoice.amount, 0);
}
