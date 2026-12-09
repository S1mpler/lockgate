import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { Compiler } from "../compiler/compiler.js";
import { defineTool } from "../descriptor/define-tool.js";
import type { CallContext, Effects, ToolDescriptor } from "../descriptor/descriptor.js";
import type { Executor } from "../executor/executor.js";
import type { Journal, RunEvent } from "../journal/events.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { objectSchema } from "../test-support/schema.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeModeOptions, type CodeResult, codeMode, type RunOptions } from "./code-mode.js";

interface Invoice {
  customerId: string;
  amount: number;
}

const INVOICES: Invoice[] = [
  { customerId: "acme", amount: 7_000 },
  { customerId: "acme", amount: 5_000 },
  { customerId: "globex", amount: 900 },
];

function billingTools() {
  const listInvoices = vi.fn(({ customerId }: { customerId: string }) =>
    INVOICES.filter((invoice) => invoice.customerId === customerId),
  );
  const sendReminder = vi.fn(({ customerId }: { customerId: string }) => ({ sentTo: customerId }));
  const tools = [
    tool("billing.listInvoices", "read", listInvoices),
    tool("billing.sendReminder", "write", sendReminder),
    tool("billing.deleteCustomer", "destructive", () => "deleted"),
    tool("billing.failing", "read", () => {
      throw new Error("billing service is down");
    }),
  ];
  return { tools, listInvoices, sendReminder };
}

function tool<Input extends object>(
  name: string,
  effects: Effects,
  invoke: (input: Input, ctx: CallContext) => unknown,
): ToolDescriptor {
  return defineTool({ name, description: "", effects, input: objectSchema<Input>(), invoke });
}

async function billingCodeMode(overrides: Partial<CodeModeOptions> = {}) {
  const billing = billingTools();
  const events: RunEvent[] = [];
  const code = codeMode({
    registry: await createRegistry(billing.tools),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
    watch: (event) => events.push(event),
    ...overrides,
  });
  return { code, events, ...billing };
}

function eventTypes(journal: Journal): string[] {
  return journal.events.map((event) => event.type);
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

describe("a run that completes", () => {
  it("returns only what the script returns", async () => {
    const { code } = await billingCodeMode();

    const result = await code.execute({
      code: `
        const customers = ["acme", "globex"];
        const totals = await Promise.all(customers.map(async (customerId) => {
          const invoices = await codemode.billing.listInvoices({ customerId });
          return { customerId, total: invoices.reduce((sum, i) => sum + i.amount, 0) };
        }));
        return totals.filter((t) => t.total > 10_000);
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toEqual([{ customerId: "acme", total: 12_000 }]);
  });

  it("records every step in the journal and tells the listener as it happens", async () => {
    const { code, events } = await billingCodeMode();

    const result = await code.execute({
      code: `return (await codemode.billing.listInvoices({ customerId: "globex" })).length;`,
    });

    expect(eventTypes(result.journal)).toEqual([
      "run.started",
      "tool.requested",
      "policy.decided",
      "tool.completed",
      "run.completed",
    ]);
    expect(events).toEqual(result.journal.events);
    expect(result.journal.events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4]);
    expect(result.journal.events[0]).toMatchObject({
      executor: "unsafe-in-process",
      capabilities: { isolation: "none" },
    });
    expect(result.journal.events[2]).toMatchObject({
      callId: "call-1",
      decision: { kind: "allow", rule: "allow-read" },
    });
  });

  it("tells every listener of a list every event", async () => {
    const first: RunEvent[] = [];
    const second: RunEvent[] = [];
    const { code } = await billingCodeMode({
      watch: [(event) => first.push(event), (event) => second.push(event)],
    });

    const result = await code.execute({
      code: `return (await codemode.billing.listInvoices({ customerId: "globex" })).length;`,
    });

    expect(first).toEqual(result.journal.events);
    expect(second).toEqual(result.journal.events);
  });

  it("gives the host context to tools and policy rules, and keeps it out of the journal", async () => {
    const seenByTool = vi.fn();
    const seenByRule = vi.fn();
    const code = codeMode({
      registry: await createRegistry([
        tool("whoami", "read", (_input, ctx) => seenByTool(ctx.context)),
      ]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [
        {
          name: "allow-all",
          decide: (_call, ctx) => {
            seenByRule(ctx.context);
            return { kind: "allow" };
          },
        },
      ],
    });

    const result = await code.execute(
      { code: "await codemode.whoami({}); return 1;" },
      { context: { customerId: "secret-customer" } },
    );

    expect(seenByTool).toHaveBeenCalledWith({ customerId: "secret-customer" });
    expect(seenByRule).toHaveBeenCalledWith({ customerId: "secret-customer" });
    expect(JSON.stringify(result.journal)).not.toContain("secret-customer");
  });

  it("types the host context once for policy rules and runs", async () => {
    interface Session {
      isAdmin: boolean;
    }
    const code = codeMode<Session>({
      registry: await createRegistry([tool("billing.listInvoices", "read", () => [])]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [
        {
          name: "admins-only",
          decide: (_call, ctx) =>
            ctx.context.isAdmin ? { kind: "allow" } : { kind: "deny", reason: "Admins only." },
        },
      ],
    });

    const asAdmin = await code.execute(
      { code: "return await codemode.billing.listInvoices({});" },
      { context: { isAdmin: true } },
    );
    const asGuest = await code.execute(
      { code: "return await codemode.billing.listInvoices({});" },
      { context: { isAdmin: false } },
    );

    expectTypeOf(code.execute).parameter(1).toEqualTypeOf<RunOptions<Session> | undefined>();
    expect(asAdmin.status).toBe("completed");
    expect(asGuest).toMatchObject({ status: "failed", error: { message: /Admins only/ } });
  });
});

describe("a tool called without an input", () => {
  it("receives an empty object", async () => {
    const ping = vi.fn(() => "pong");
    const code = codeMode({
      registry: await createRegistry([tool("ping", "read", ping)]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
    });

    const result = await code.execute({ code: "return await codemode.ping();" });

    assertStatus(result, "completed");
    expect(result.value).toBe("pong");
    expect(ping).toHaveBeenCalledWith({}, expect.anything());
  });
});

describe("the prompt", () => {
  it("shows the model the typed API and follows the registry", async () => {
    const registry = await createRegistry([tool("crm.list", "read", () => [])]);
    const code = codeMode({
      registry,
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [],
    });

    expect(code.description).toContain("JavaScript");
    expect(code.description).toContain(code.typings.trimEnd());

    await registry.add(tool("crm.get", "read", () => null));

    expect(code.typings).toContain("get(input?:");
  });

  it("can be replaced by the host", async () => {
    const code = codeMode({
      registry: await createRegistry(),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [],
      prompt: { describe: ({ language }) => `Write ${language}.` },
    });

    expect(code.description).toBe("Write javascript.");
  });
});

describe("a tool call that does not go through", () => {
  it("throws a denial the script can catch, and never invokes the tool", async () => {
    const { code } = await billingCodeMode();

    const result = await code.execute({
      code: `
        try { await codemode.billing.deleteCustomer({}); }
        catch (error) { return error.message; }
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toMatch(/^Denied by policy rule "deny-destructive"/);
    expect(eventTypes(result.journal)).not.toContain("tool.completed");
  });

  it("drops a tool output past the limit and says whether the tool made its change", async () => {
    const big = "x".repeat(2_000);
    const code = codeMode({
      registry: await createRegistry([
        tool("files.read", "read", () => big),
        tool("files.write", "write", () => big),
      ]),
      sandbox: { executor: unsafeInProcessExecutor(), maxToolOutput: 1_000 },
      rules: [{ name: "allow-all", decide: () => ({ kind: "allow" }) }],
    });

    const result = await code.execute({
      code: `
        const errors = [];
        for (const call of [codemode.files.read, codemode.files.write]) {
          try { await call(); } catch (error) { errors.push(error.message); }
        }
        return errors;
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toEqual([
      "files.read ran, but returned 2002 bytes and the limit for one tool output is 1000, so the output was dropped. Ask for less, for example with a filter or a smaller page.",
      "files.write ran, but returned 2002 bytes and the limit for one tool output is 1000, so the output was dropped. Ask for less, for example with a filter or a smaller page. Do not call it again for the output: its change is already made.",
    ]);
    expect(JSON.stringify(result.journal)).not.toContain(big);
  });

  it("throws the tool's own error message", async () => {
    const { code } = await billingCodeMode();

    const result = await code.execute({
      code: `try { await codemode.billing.failing({}); } catch (error) { return error.message; }`,
    });

    assertStatus(result, "completed");
    expect(result.value).toBe("billing service is down");
    expect(eventTypes(result.journal)).toContain("tool.failed");
  });

  it("stops calling tools past the limit", async () => {
    const { code, listInvoices } = await billingCodeMode({
      sandbox: { executor: unsafeInProcessExecutor(), maxToolCalls: 2 },
    });

    const result = await code.execute({
      code: `
        for (let i = 0; i < 5; i++) await codemode.billing.listInvoices({ customerId: "acme" });
      `,
    });

    assertStatus(result, "failed");
    expect(result.error.message).toBe("The script made more than 2 tool calls.");
    expect(listInvoices).toHaveBeenCalledTimes(2);
  });
});

describe("a run that fails", () => {
  it("points at the failing line of the code", async () => {
    const { code } = await billingCodeMode();

    const result = await code.execute({
      code: ["const invoices = [];", "const first = invoices[0];", "return first.amount;"].join(
        "\n",
      ),
    });

    assertStatus(result, "failed");
    expect(result.error.line).toBe(3);
    expect(result.error.codeExcerpt).toBe(
      [
        "  1 | const invoices = [];",
        "  2 | const first = invoices[0];",
        "> 3 | return first.amount;",
      ].join("\n"),
    );
    expect(eventTypes(result.journal).at(-1)).toBe("run.failed");
  });

  it("rejects code that does not compile without starting the sandbox", async () => {
    const run = vi.fn();
    const executor: Executor = { ...unsafeInProcessExecutor(), run };
    const compiler: Compiler = {
      language: "typescript",
      compile: async () => ({
        status: "rejected",
        diagnostics: [{ line: 1, message: "Property 'amont' does not exist." }],
      }),
    };
    const { code } = await billingCodeMode({ sandbox: { executor }, compiler });

    const result = await code.execute({ code: "return invoice.amont;" });

    assertStatus(result, "failed");
    expect(result.error.message).toBe(
      "The code did not compile:\nline 1: Property 'amont' does not exist.",
    );
    expect(result.error.codeExcerpt).toBe("> 1 | return invoice.amont;");
    expect(run).not.toHaveBeenCalled();
    expect(eventTypes(result.journal)).toEqual(["run.started", "compile.rejected", "run.failed"]);
  });

  it("refuses a result that is larger than the limit", async () => {
    const { code } = await billingCodeMode({
      sandbox: { executor: unsafeInProcessExecutor(), maxOutput: 50 },
    });

    const result = await code.execute({ code: `return "x".repeat(200);` });

    assertStatus(result, "failed");
    expect(result.error.message).toMatch(/returned 202 bytes and the limit is 50/);
  });

  it("reports a sandbox that breaks", async () => {
    const executor: Executor = {
      ...unsafeInProcessExecutor(),
      run: async () => {
        throw new Error("out of memory");
      },
    };
    const { code } = await billingCodeMode({ sandbox: { executor } });

    const result = await code.execute({ code: "return 1;" });

    assertStatus(result, "failed");
    expect(result.error.message).toBe("The sandbox stopped working: out of memory");
  });

  it("records what the sandbox logs", async () => {
    const executor: Executor = {
      ...unsafeInProcessExecutor(),
      run: async (request) => {
        request.log({ level: "warn", message: "careful" });
        return { status: "completed", value: null };
      },
    };
    const { code } = await billingCodeMode({ sandbox: { executor } });

    const result = await code.execute({ code: "" });

    expect(result.journal.events[1]).toMatchObject({
      type: "sandbox.log",
      level: "warn",
      message: "careful",
    });
  });

  it("stops recording logs past the limit and says so once", async () => {
    const executor: Executor = {
      ...unsafeInProcessExecutor(),
      run: async (request) => {
        for (let line = 0; line < 1_000; line++) request.log({ level: "log", message: "spam" });
        return { status: "completed", value: null };
      },
    };
    const { code } = await billingCodeMode({ sandbox: { executor, maxLogs: 1_000 } });

    const result = await code.execute({ code: "" });

    const logs = result.journal.events.filter((event) => event.type === "sandbox.log");
    expect(logs.length).toBeLessThan(15);
    expect(logs.at(-1)).toMatchObject({
      level: "warn",
      message: "The script logged more than 1000 bytes. Later output was dropped.",
    });
  });
});

describe("a run that waits for a human", () => {
  const REMIND_OVERDUE = `
    const invoices = await codemode.billing.listInvoices({ customerId: "acme" });
    const reminder = await codemode.billing.sendReminder({ customerId: "acme" });
    return { invoices: invoices.length, reminder };
  `;

  it("suspends before the write and names the call that waits", async () => {
    const { code, sendReminder } = await billingCodeMode();

    const result = await code.execute({ code: REMIND_OVERDUE });

    assertStatus(result, "suspended");
    expect(result.pending).toMatchObject({
      callId: "call-2",
      tool: "billing.sendReminder",
      input: { customerId: "acme" },
      effects: "write",
      prompt: "Allow billing.sendReminder to make changes?",
      rule: "ask-before-write",
    });
    expect(sendReminder).not.toHaveBeenCalled();
    expect(eventTypes(result.journal).at(-1)).toBe("run.suspended");
  });

  it("continues after approval without repeating completed calls", async () => {
    const { code, listInvoices, sendReminder } = await billingCodeMode();
    const suspended = await code.execute({ code: REMIND_OVERDUE });
    const stored: Journal = JSON.parse(JSON.stringify(suspended.journal));

    const result = await code.resume(stored, { kind: "allow" });

    assertStatus(result, "completed");
    expect(result.value).toEqual({ invoices: 2, reminder: { sentTo: "acme" } });
    expect(listInvoices).toHaveBeenCalledTimes(1);
    expect(sendReminder).toHaveBeenCalledTimes(1);
    expect(eventTypes(result.journal).slice(-4)).toEqual([
      "run.resumed",
      "policy.decided",
      "tool.completed",
      "run.completed",
    ]);
    expect(result.journal.events.at(-3)).toMatchObject({
      decision: { kind: "allow", rule: "host-answer" },
    });
    expect(stored.events).toHaveLength(suspended.journal.events.length);
  });

  it("throws in the script when the human says no", async () => {
    const { code, sendReminder } = await billingCodeMode();
    const suspended = await code.execute({
      code: `
        try { await codemode.billing.sendReminder({ customerId: "acme" }); }
        catch (error) { return error.message; }
      `,
    });

    const result = await code.resume(suspended.journal, { kind: "deny", reason: "Not today." });

    assertStatus(result, "completed");
    expect(result.value).toBe('Denied by policy rule "host-answer": Not today.');
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("can suspend again at a later write", async () => {
    const { code, sendReminder } = await billingCodeMode();
    const first = await code.execute({
      code: `
        await codemode.billing.sendReminder({ customerId: "acme" });
        await codemode.billing.sendReminder({ customerId: "globex" });
        return "both sent";
      `,
    });

    const second = await code.resume(first.journal, { kind: "allow" });
    assertStatus(second, "suspended");
    expect(second.pending.input).toEqual({ customerId: "globex" });

    const third = await code.resume(second.journal, { kind: "allow" });
    assertStatus(third, "completed");
    expect(third.value).toBe("both sent");
    expect(sendReminder).toHaveBeenCalledTimes(2);
  });

  it("lets calls that already started finish before it returns", async () => {
    const slowRead = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return "slow result";
    });
    const code = codeMode({
      registry: await createRegistry([
        tool("slow.read", "read", slowRead),
        tool("fast.write", "write", () => "written"),
      ]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
    });

    const suspended = await code.execute({
      code: `
        const [read, written] = await Promise.all([codemode.slow.read({}), codemode.fast.write({})]);
        return [read, written];
      `,
    });

    assertStatus(suspended, "suspended");
    expect(eventTypes(suspended.journal)).toContain("tool.completed");

    const result = await code.resume(suspended.journal, { kind: "allow" });

    assertStatus(result, "completed");
    expect(result.value).toEqual(["slow result", "written"]);
    expect(slowRead).toHaveBeenCalledTimes(1);
  });

  it("answers parallel calls in the order they finished before the pause", async () => {
    const after = (ms: number) => () => new Promise((resolve) => setTimeout(resolve, ms, ms));
    const code = codeMode({
      registry: await createRegistry([
        tool("slow", "read", after(30)),
        tool("fast", "read", after(1)),
        tool("noteSlow", "read", () => "noted"),
        tool("noteFast", "read", () => "noted"),
        tool("send", "write", () => "sent"),
      ]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
    });
    const suspended = await code.execute({
      code: `
        await Promise.all([
          codemode.slow().then(() => codemode.noteSlow()),
          codemode.fast().then(() => codemode.noteFast()),
        ]);
        return await codemode.send();
      `,
    });
    assertStatus(suspended, "suspended");

    const result = await code.resume(suspended.journal, { kind: "allow" });

    assertStatus(result, "completed");
    expect(result.value).toBe("sent");
  });

  it("fails loudly when the script does something else the second time", async () => {
    const { code, sendReminder } = await billingCodeMode();
    const suspended = await code.execute({
      code: `await codemode.billing.sendReminder({ customerId: "acme" });`,
    });
    const journalOfAnotherScript: Journal = JSON.parse(
      JSON.stringify(suspended.journal).replace(
        '"input":{"customerId":"acme"}',
        '"input":{"customerId":"globex"}',
      ),
    );

    const result = await code.resume(journalOfAnotherScript, { kind: "allow" });

    assertStatus(result, "failed");
    expect(result.error.message).toMatch(/did not repeat its earlier steps/);
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("gives the sandbox the same run id and start time when it resumes", async () => {
    const inner = unsafeInProcessExecutor();
    const seen: Array<{ runId: string; startedAt: number }> = [];
    const executor: Executor = {
      ...inner,
      run: (request) => {
        seen.push({ runId: request.runId, startedAt: request.startedAt });
        return inner.run(request);
      },
    };
    const { code } = await billingCodeMode({ sandbox: { executor } });
    const suspended = await code.execute({
      code: `await codemode.billing.sendReminder({ customerId: "acme" });`,
    });
    await new Promise((resolve) => setTimeout(resolve, 5));

    await code.resume(suspended.journal, { kind: "allow" });

    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0]?.startedAt).toBe(Date.parse(suspended.journal.events[0]?.at ?? ""));
  });

  it("refuses to resume the same pause twice, even from another code tool", async () => {
    const { code, sendReminder } = await billingCodeMode();
    const later = await billingCodeMode();
    const suspended = await code.execute({ code: REMIND_OVERDUE });
    const stored: Journal = JSON.parse(JSON.stringify(suspended.journal));

    const [first, second] = await Promise.all([
      code.resume(stored, { kind: "allow" }),
      later.code.resume(stored, { kind: "allow" }),
    ]);

    expect(first.status).not.toBe("failed");
    expect(second).toMatchObject({
      status: "failed",
      error: { message: expect.stringMatching(/call-2 of run .+ was already resumed/) },
    });
    expect(second.journal.events.at(-1)).toMatchObject({ type: "run.failed" });
    expect(stored.events.at(-1)?.type).toBe("run.suspended");
    expect(sendReminder).toHaveBeenCalledTimes(1);
    expect(later.sendReminder).not.toHaveBeenCalled();
  });

  it("asks the host's ledger before it resumes", async () => {
    const claim = vi.fn(async () => false);
    const { code, sendReminder } = await billingCodeMode({ store: { resumes: { claim } } });
    const suspended = await code.execute({ code: REMIND_OVERDUE });

    const result = await code.resume(suspended.journal, { kind: "allow" });

    expect(result).toMatchObject({ status: "failed", error: { message: /already resumed/ } });
    expect(claim).toHaveBeenCalledWith(
      `${suspended.journal.runId}/${suspended.journal.events.at(-1)?.seq}`,
    );
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("refuses a journal it cannot read", async () => {
    const { code } = await billingCodeMode();
    const completed = await code.execute({ code: "return 1;" });
    const fromTheFuture = { ...completed.journal, formatVersion: 3 } as unknown as Journal;

    await expect(code.resume(fromTheFuture, { kind: "allow" })).rejects.toThrow(/format version 3/);
    await expect(code.resume(completed.journal, { kind: "allow" })).rejects.toThrow(
      /no tool call that waits/,
    );
  });
});

describe("the limits of the sandbox", () => {
  it("reach the executor from texts with units, with the defaults for the rest", async () => {
    const run = vi.fn(unsafeInProcessExecutor().run);
    const executor: Executor = { ...unsafeInProcessExecutor(), run };
    const { code } = await billingCodeMode({
      sandbox: { executor, timeout: "50ms", memory: "32mb", maxOutput: "2kb", maxLogs: 512 },
    });

    await code.execute({ code: "return 1;" });

    expect(run.mock.calls[0]?.[0].limits).toEqual({
      timeoutMs: 50,
      memoryMb: 32,
      maxToolCalls: 100,
      maxOutputBytes: 2_048,
      maxDirectOutputBytes: 2_048,
      maxLogBytes: 512,
      maxToolOutputBytes: 1_048_576,
    });
  });

  it("hold when given as a text: a result past it is refused", async () => {
    const { code } = await billingCodeMode({
      sandbox: { executor: unsafeInProcessExecutor(), maxOutput: "1kb" },
    });

    const result = await code.execute({ code: `return "x".repeat(2_000);` });

    assertStatus(result, "failed");
    expect(result.error.message).toMatch(/the limit is 1024/);
  });

  it("refuse a text that is not an amount, and name the option", async () => {
    await expect(
      billingCodeMode({
        sandbox: { executor: unsafeInProcessExecutor(), timeout: "soon" as never },
      }),
    ).rejects.toThrow(
      '"sandbox.timeout" is "soon". Give a number of milliseconds or a text such as "20s".',
    );
    await expect(
      billingCodeMode({
        sandbox: { executor: unsafeInProcessExecutor(), memory: "64 megs" as never },
      }),
    ).rejects.toThrow(
      '"sandbox.memory" is "64 megs". Give a number of bytes or a text such as "64kb".',
    );
  });
});

describe("untypedTools", () => {
  it("names the tools whose result a script reads as any", async () => {
    const tool = (name: string, output?: ToolDescriptor["output"]): ToolDescriptor => ({
      name,
      description: "",
      input: { type: "object" },
      ...(output !== undefined && { output }),
      effects: "read",
      effectsSource: "declared",
      invoke: async () => null,
    });
    const code = codeMode({
      registry: await createRegistry([tool("crm.find"), tool("crm.count", { type: "number" })]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
    });

    expect(code.untypedTools).toEqual(["crm.find"]);
  });
});

describe("close", () => {
  it("closes the sources of the registry, in search mode too", async () => {
    for (const discovery of ["full", "search"] as const) {
      let closed = 0;
      const code = codeMode({
        registry: await createRegistry([
          {
            name: "crm",
            load: async () => [],
            close: async () => {
              closed += 1;
            },
          },
        ]),
        sandbox: { executor: unsafeInProcessExecutor() },
        rules: defaultRules(),
        prompt: { discovery },
      });

      await code.close();

      expect(closed).toBe(1);
    }
  });
});
