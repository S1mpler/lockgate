import {
  type CodeResult,
  codeMode,
  createRegistry,
  defaultRules,
  type Effects,
  type Journal,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { describe, expect, it, vi } from "vitest";
import { quickjs } from "./quickjs-executor.js";

const INVOICES = [
  { customerId: "acme", amount: 7_000 },
  { customerId: "acme", amount: 5_000 },
  { customerId: "globex", amount: 900 },
];

function tool(name: string, effects: Effects, invoke: (input: never) => unknown): ToolDescriptor {
  return {
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async (input) => invoke(input as never),
  };
}

async function billing() {
  const sendReminder = vi.fn((input: { customerId: string; reference: number }) => ({
    sent: input.reference,
  }));
  const code = codeMode({
    registry: await createRegistry([
      tool("billing.listInvoices", "read", ({ customerId }: { customerId: string }) =>
        INVOICES.filter((invoice) => invoice.customerId === customerId),
      ),
      tool("billing.sendReminder", "write", sendReminder),
      tool("billing.deleteCustomer", "destructive", () => "deleted"),
    ]),
    sandbox: { executor: quickjs() },
    rules: defaultRules(),
  });
  return { code, sendReminder };
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

describe("codeMode with the QuickJS executor", () => {
  it("runs a script that joins and filters tool results inside the sandbox", async () => {
    const { code } = await billing();

    const result = await code.execute({
      code: `
        const totals = await Promise.all(["acme", "globex"].map(async (customerId) => {
          const invoices = await codemode.billing.listInvoices({ customerId });
          return { customerId, total: invoices.reduce((sum, invoice) => sum + invoice.amount, 0) };
        }));
        return totals.filter((entry) => entry.total > 10_000);
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toEqual([{ customerId: "acme", total: 12_000 }]);
    expect(result.journal.events[0]).toMatchObject({
      executor: "quickjs",
      capabilities: { isolation: "wasm", network: "none" },
    });
  });

  it("lets the script catch a denied call", async () => {
    const { code } = await billing();

    const result = await code.execute({
      code: `
        try { await codemode.billing.deleteCustomer({}); }
        catch (error) { return error.message; }
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toMatch(/^Denied by policy rule "deny-destructive"/);
  });

  it("points at the failing line of the model's code", async () => {
    const { code } = await billing();

    const result = await code.execute({
      code: [
        `const invoices = await codemode.billing.listInvoices({ customerId: "nobody" });`,
        "const first = invoices[0];",
        "return first.amount;",
      ].join("\n"),
    });

    assertStatus(result, "failed");
    expect(result.error.message).toBe("TypeError: cannot read property 'amount' of undefined");
    expect(result.error.line).toBe(3);
    expect(result.error.codeExcerpt).toContain("> 3 | return first.amount;");
  });

  it("records console output in the journal", async () => {
    const { code } = await billing();

    const result = await code.execute({ code: `console.warn("two invoices overdue");` });

    expect(result.journal.events).toContainEqual(
      expect.objectContaining({
        type: "sandbox.log",
        level: "warn",
        message: "two invoices overdue",
      }),
    );
  });

  it("resumes a stored run and repeats its clock and random numbers", async () => {
    const { code, sendReminder } = await billing();
    const suspended = await code.execute({
      code: `
        const reference = Math.floor(Math.random() * 1e9) + Date.now();
        const invoices = await codemode.billing.listInvoices({ customerId: "acme" });
        const reminder = await codemode.billing.sendReminder({ customerId: "acme", reference });
        return { invoices: invoices.length, matches: reminder.sent === reference };
      `,
    });
    assertStatus(suspended, "suspended");
    const stored: Journal = JSON.parse(JSON.stringify(suspended.journal));
    await new Promise((resolve) => setTimeout(resolve, 5));

    const result = await code.resume(stored, { kind: "allow" });

    assertStatus(result, "completed");
    expect(result.value).toEqual({ invoices: 2, matches: true });
    expect(sendReminder).toHaveBeenCalledTimes(1);
  });
});
