import { describe, expect, it, vi } from "vitest";
import { defineTool } from "../descriptor/define-tool.js";
import type { CallContext, Effects, ToolDescriptor } from "../descriptor/descriptor.js";
import type { Journal } from "../journal/events.js";
import type { Plan, PlanResult } from "../plan/plan.js";
import { defaultRules } from "../policy/default-rules.js";
import type { Policy } from "../policy/policy.js";
import { allow, ask, deny } from "../policy/rules.js";
import { createRegistry } from "../registry/registry.js";
import { objectSchema } from "../test-support/schema.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeResult, codeMode } from "./code-mode.js";

const CUSTOMERS = [
  { id: "acme", overdue: true },
  { id: "globex", overdue: true },
  { id: "initech", overdue: false },
];

function tool<Input extends object>(
  name: string,
  effects: Effects,
  invoke: (input: Input, ctx: CallContext) => unknown,
  simulate?: (input: Input, ctx: CallContext) => unknown,
): ToolDescriptor {
  return defineTool({
    name,
    description: "",
    effects,
    input: objectSchema<Input>(),
    invoke,
    ...(simulate && { simulate }),
  });
}

async function billing(policy: Policy = defaultRules()) {
  const listCustomers = vi.fn(() => CUSTOMERS);
  const sendReminder = vi.fn(({ customerId }: { customerId: string }) => ({
    sent: customerId,
  }));
  const voidInvoice = vi.fn(() => "voided");
  const tools = [
    tool("billing.listCustomers", "read", listCustomers),
    tool("billing.sendReminder", "write", sendReminder, ({ customerId }) => ({
      sent: customerId,
      preview: true,
    })),
    tool("billing.archive", "write", () => "archived"),
    tool("billing.deleteCustomer", "destructive", () => "deleted"),
    tool("billing.voidInvoice", "destructive", voidInvoice),
  ];
  const code = codeMode({
    registry: await createRegistry(tools),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: policy,
  });
  return { code, listCustomers, sendReminder, voidInvoice };
}

const REMIND_OVERDUE = `
  const customers = await codemode.billing.listCustomers({});
  const sent = [];
  for (const customer of customers.filter((c) => c.overdue)) {
    sent.push(await codemode.billing.sendReminder({ customerId: customer.id }));
  }
  return sent;
`;

function assertPlanned(
  result: PlanResult,
): asserts result is Extract<PlanResult, { status: "planned" }> {
  if (result.status !== "planned") {
    throw new Error(`Expected planned, got ${JSON.stringify(result, null, 2)}`);
  }
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

function eventTypes(journal: Journal): string[] {
  return journal.events.map((event) => event.type);
}

describe("a dry run", () => {
  it("runs the reads, simulates the writes and lists them as the plan", async () => {
    const { code, listCustomers, sendReminder } = await billing();

    const result = await code.plan({ code: REMIND_OVERDUE });

    assertPlanned(result);
    expect(listCustomers).toHaveBeenCalledOnce();
    expect(sendReminder).not.toHaveBeenCalled();
    expect(result.value).toEqual([
      { sent: "acme", preview: true },
      { sent: "globex", preview: true },
    ]);
    expect(result.plan.runId).toBe(result.journal.runId);
    expect(
      result.plan.changes.map(({ tool, input, decision }) => ({
        tool,
        input,
        kind: decision.kind,
      })),
    ).toEqual([
      { tool: "billing.sendReminder", input: { customerId: "acme" }, kind: "ask" },
      { tool: "billing.sendReminder", input: { customerId: "globex" }, kind: "ask" },
    ]);
    expect(eventTypes(result.journal)).toContain("tool.simulated");
    expect(eventTypes(result.journal).at(-1)).toBe("run.planned");
  });

  it("gives the script null for a write that cannot simulate", async () => {
    const { code } = await billing();

    const result = await code.plan({ code: "return await codemode.billing.archive({});" });

    assertPlanned(result);
    expect(result.value).toBeNull();
    expect(result.plan.changes.map((change) => change.tool)).toEqual(["billing.archive"]);
  });

  it("refuses a denied write as a real run does, and leaves it out of the plan", async () => {
    const { code } = await billing();

    const result = await code.plan({
      code: `
        try {
          await codemode.billing.deleteCustomer({ customerId: "acme" });
        } catch (error) {
          return error.message;
        }
      `,
    });

    assertPlanned(result);
    expect(result.value).toContain('Denied by policy rule "deny-destructive"');
    expect(result.plan.changes).toEqual([]);
  });

  it("labels a simulated output like a real one, so data-flow rules decide alike", async () => {
    const sendEmail = vi.fn(() => "sent");
    const tools = [
      defineTool({
        name: "support.importTicket",
        description: "",
        effects: "write",
        labels: ["untrusted"],
        input: objectSchema<object>(),
        invoke: () => "real ticket",
        simulate: () => "preview of the ticket",
      }),
      tool("email.send", "write", sendEmail),
    ];
    const code = codeMode({
      registry: await createRegistry(tools),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [deny("email.send", { after: "untrusted" }), allow("*")],
    });

    const result = await code.plan({
      code: `
        await codemode.support.importTicket({});
        try {
          await codemode.email.send({});
        } catch (error) {
          return error.message;
        }
      `,
    });

    assertPlanned(result);
    expect(result.value).toContain("untrusted");
    expect(result.plan.changes.map((change) => change.tool)).toEqual(["support.importTicket"]);
    const simulated = result.journal.events.find((event) => event.type === "tool.simulated");
    expect(simulated).toMatchObject({ labels: ["untrusted"] });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("fails a read that the policy would ask a person about", async () => {
    const { code, listCustomers } = await billing([ask("billing.listCustomers")]);

    const result = await code.plan({ code: "return await codemode.billing.listCustomers({});" });

    expect(result.status).toBe("failed");
    expect(listCustomers).not.toHaveBeenCalled();
    if (result.status === "failed") expect(result.error.message).toContain("a dry run asks nobody");
  });
});

describe("a run with an approved plan", () => {
  it("makes the planned changes without asking", async () => {
    const { code, sendReminder } = await billing();
    const planned = await code.plan({ code: REMIND_OVERDUE });
    assertPlanned(planned);

    const result = await code.execute({ code: REMIND_OVERDUE }, { approvedPlan: planned.plan });

    assertStatus(result, "completed");
    expect(sendReminder).toHaveBeenCalledTimes(2);
    expect(result.value).toEqual([{ sent: "acme" }, { sent: "globex" }]);
    const applied = result.journal.events.find((event) => event.type === "plan.applied");
    expect(applied).toMatchObject({ planRunId: planned.plan.runId, changes: 2 });
    const rules = result.journal.events.flatMap((event) =>
      event.type === "policy.decided" ? [event.decision.rule] : [],
    );
    expect(rules).toEqual(["allow-read", "approved-plan", "approved-plan"]);
  });

  it("asks about a change that is not in the plan", async () => {
    const { code, sendReminder } = await billing();
    const plan: Plan = await planOf(code, 'codemode.billing.sendReminder({ customerId: "acme" })');

    const result = await code.execute(
      { code: 'return await codemode.billing.sendReminder({ customerId: "globex" });' },
      { approvedPlan: plan },
    );

    assertStatus(result, "suspended");
    expect(result.pending.input).toEqual({ customerId: "globex" });
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("approves each planned change once", async () => {
    const { code, sendReminder } = await billing();
    const plan = await planOf(code, 'codemode.billing.sendReminder({ customerId: "acme" })');

    const result = await code.execute(
      {
        code: `
          await codemode.billing.sendReminder({ customerId: "acme" });
          await codemode.billing.sendReminder({ customerId: "acme" });
        `,
      },
      { approvedPlan: plan },
    );

    assertStatus(result, "suspended");
    expect(result.pending.callId).toBe("call-2");
    expect(sendReminder).toHaveBeenCalledOnce();
  });

  it("never overrides a denial", async () => {
    const { code, voidInvoice } = await billing();
    const plan: Plan = {
      runId: "forged",
      changes: [
        {
          callId: "call-1",
          tool: "billing.voidInvoice",
          input: { invoiceId: "inv-1" },
          effects: "destructive",
          effectsSource: "declared",
          labelsSeen: [],
          decision: { kind: "allow", rule: "made-up" },
        },
      ],
    };

    const result = await code.execute(
      { code: 'return await codemode.billing.voidInvoice({ invoiceId: "inv-1" });' },
      { approvedPlan: plan },
    );

    assertStatus(result, "failed");
    expect(voidInvoice).not.toHaveBeenCalled();
  });

  it("counts the changes made before a pause when the run resumes", async () => {
    const { code, sendReminder } = await billing();
    const plan = await planOf(code, 'codemode.billing.sendReminder({ customerId: "acme" })');
    const script = `
      await codemode.billing.sendReminder({ customerId: "acme" });
      await codemode.billing.sendReminder({ customerId: "globex" });
      await codemode.billing.sendReminder({ customerId: "acme" });
    `;

    const first = await code.execute({ code: script }, { approvedPlan: plan });
    assertStatus(first, "suspended");
    expect(first.pending.input).toEqual({ customerId: "globex" });

    const second = await code.resume(first.journal, { kind: "allow" }, { approvedPlan: plan });

    assertStatus(second, "suspended");
    expect(second.pending.callId).toBe("call-3");
    expect(sendReminder).toHaveBeenCalledTimes(2);
  });
});

describe("idempotency keys", () => {
  it("give a call the same key each time a resume makes it, so the API can drop the repeat", async () => {
    const keys: string[] = [];
    const tools = [
      tool("crm.update", "write", (_input: object, ctx) => {
        keys.push(ctx.idempotencyKey);
        return "ok";
      }),
    ];
    const code = codeMode({
      registry: await createRegistry(tools),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
      store: { resumes: { claim: () => true } },
    });

    const suspended = await code.execute({ code: "return await codemode.crm.update({});" });
    assertStatus(suspended, "suspended");
    await code.resume(structuredClone(suspended.journal), { kind: "allow" });
    await code.resume(structuredClone(suspended.journal), { kind: "allow" });

    expect(keys).toEqual([
      `${suspended.journal.runId}/call-1`,
      `${suspended.journal.runId}/call-1`,
    ]);
  });
});

async function planOf(code: Awaited<ReturnType<typeof billing>>["code"], call: string) {
  const result = await code.plan({ code: `return await ${call};` });
  assertPlanned(result);
  return result.plan;
}
