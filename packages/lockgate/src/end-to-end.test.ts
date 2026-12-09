import { describe, expect, it } from "vitest";
import {
  type CodeResult,
  codeMode,
  createRegistry,
  defaultPolicy,
  type ToolDescriptor,
} from "./index.js";
import { quickjs } from "./quickjs.js";

const INVOICES = [
  { customerId: "acme", amount: 7_000, status: "overdue" },
  { customerId: "acme", amount: 5_000, status: "overdue" },
  { customerId: "globex", amount: 900, status: "paid" },
];

const listInvoices: ToolDescriptor = {
  name: "billing.listInvoices",
  description: "List a customer's invoices.",
  input: {
    type: "object",
    properties: { customerId: { type: "string" } },
    required: ["customerId"],
  },
  output: {
    type: "array",
    items: {
      type: "object",
      properties: {
        amount: { type: "number" },
        status: { enum: ["overdue", "paid"] },
      },
      required: ["amount", "status"],
    },
  },
  effects: "read",
  effectsSource: "declared",
  invoke: async (input) =>
    INVOICES.filter(
      (invoice) => invoice.customerId === (input as { customerId: string }).customerId,
    ),
};

async function billing() {
  return codeMode({
    registry: await createRegistry([listInvoices]),
    executor: quickjs(),
    policy: defaultPolicy(),
  });
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

describe("lockgate, from TypeScript to tool calls", () => {
  it("asks the model for TypeScript by default", async () => {
    const code = await billing();

    expect(code.description).toContain("Run TypeScript code");
    expect(code.typings).toContain('status: "overdue" | "paid";');
  });

  it("runs a typed script in the sandbox", async () => {
    const code = await billing();

    const result = await code.execute({
      code: `
        interface Overdue { customerId: string; total: number }
        const customers: string[] = ["acme", "globex"];
        const overdue: Overdue[] = [];
        for (const customerId of customers) {
          const invoices = await codemode.billing.listInvoices({ customerId });
          const total = invoices
            .filter((invoice) => invoice.status === "overdue")
            .reduce((sum, invoice) => sum + invoice.amount, 0);
          if (total > 0) overdue.push({ customerId, total });
        }
        return overdue;
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toEqual([{ customerId: "acme", total: 12_000 }]);
  });

  it("returns a type error to the model without calling a tool", async () => {
    const code = await billing();

    const result = await code.execute({
      code: [
        `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
        `return invoices.filter((invoice) => invoice.status === "late");`,
      ].join("\n"),
    });

    assertStatus(result, "failed");
    expect(result.error.line).toBe(2);
    expect(result.error.message).toContain("no overlap");
    expect(result.error.codeExcerpt).toContain(`> 2 | return invoices.filter`);
    expect(result.journal.events.map((event) => event.type)).toEqual([
      "run.started",
      "compile.rejected",
      "run.failed",
    ]);
  });

  it("points a runtime error at the line of the TypeScript the model wrote", async () => {
    const code = await billing();

    const result = await code.execute({
      code: [
        "interface Invoice {",
        "  amount: number;",
        "}",
        `const invoices: Invoice[] = await codemode.billing.listInvoices({ customerId: "nobody" });`,
        "const first = invoices[0] as Invoice;",
        "return first.amount;",
      ].join("\n"),
    });

    assertStatus(result, "failed");
    expect(result.error.line).toBe(6);
    expect(result.error.codeExcerpt).toContain("> 6 | return first.amount;");
  });
});
