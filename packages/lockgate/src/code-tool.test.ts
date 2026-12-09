import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  allow,
  codeTool,
  defineTool,
  plainJavaScript,
  type RunEvent,
  terminalApprove,
} from "./index.js";

const findCustomer = defineTool({
  name: "crm.find",
  description: "Find a customer.",
  effects: "read",
  input: z.object({ id: z.string() }),
  output: z.object({ name: z.string() }),
  invoke: ({ id }) => ({ name: `Customer ${id}` }),
});

const renameCustomer = defineTool({
  name: "crm.rename",
  description: "Rename a customer.",
  effects: "write",
  input: z.object({ id: z.string() }),
  invoke: () => "renamed",
});

describe("codeTool", () => {
  it("runs a script against the tools with nothing but the tools given", async () => {
    const code = await codeTool({ tools: [findCustomer] });

    const result = await code.execute({
      code: `const customer = await codemode.crm.find({ id: "42" }); return customer.name;`,
    });

    expect(result).toMatchObject({ status: "completed", value: "Customer 42" });
    expect(runStarted(result.journal.events)).toMatchObject({ executor: "quickjs" });
  });

  it("checks the model's TypeScript before a run", async () => {
    const code = await codeTool({ tools: [findCustomer] });

    const result = await code.execute({ code: `return await codemode.crm.find({ id: 42 });` });

    expect(result.status).toBe("failed");
    expect(result.journal.events.map((event) => event.type)).toContain("compile.rejected");
  });

  it("applies the default rules when it gets none: a write waits for a person", async () => {
    const code = await codeTool({ tools: [renameCustomer] });

    const result = await code.execute({ code: `return await codemode.crm.rename({ id: "42" });` });

    expect(result).toMatchObject({ status: "suspended", pending: { rule: "ask-before-write" } });
  });

  it("takes an executor, rules and the other options of codeMode in place of the defaults", async () => {
    const events: string[] = [];
    const code = await codeTool({
      tools: [renameCustomer],
      sandbox: { executor: fakeExecutor() },
      rules: [allow("crm.*")],
      watch: (event) => events.push(event.type),
    });

    const result = await code.execute({ code: `return await codemode.crm.rename({ id: "42" });` });

    expect(result).toMatchObject({ status: "completed", value: "renamed" });
    expect(runStarted(result.journal.events)).toMatchObject({ executor: "fake" });
    expect(events).toContain("run.completed");
  });

  it("sends every event to each listener of a list", async () => {
    const first: string[] = [];
    const second: string[] = [];
    const code = await codeTool({
      tools: [findCustomer],
      sandbox: { executor: fakeExecutor() },
      watch: [(event) => first.push(event.type), (event) => second.push(event.type)],
    });

    await code.execute({ code: `return await codemode.crm.find({ id: "42" });` });

    expect(first).toContain("run.completed");
    expect(second).toEqual(first);
  });

  it("stops a run at the timeout of the sandbox", async () => {
    const code = await codeTool({ tools: [findCustomer], sandbox: { timeout: "50ms" } });
    const startedAt = performance.now();

    const result = await code.execute({ code: "while (true) {}" });

    expect(result.status).toBe("failed");
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });

  it("tells the host once which tools declare no output, and nothing when all do", async () => {
    const warnings: string[] = [];
    const onWarning = (message: string) => warnings.push(message);

    await codeTool({
      tools: [findCustomer, renameCustomer],
      sandbox: { executor: fakeExecutor() },
      onWarning,
    });
    await codeTool({ tools: [findCustomer], sandbox: { executor: fakeExecutor() }, onWarning });

    expect(warnings).toEqual([
      '1 of 2 tools declare no output: crm.rename. A script reads their result as "any", so the type check cannot catch a wrong property name and the model has no shape to go on. Give them an output schema.',
    ]);
  });

  it("lets a script written as a model writes one pass the type check", async () => {
    const searchPositions = defineTool({
      name: "searchPositions",
      description: "Find open positions.",
      effects: "read",
      input: z.object({ sizes: z.array(z.enum(["supramax", "panamax"])), port: z.string() }),
      output: z.object({ count: z.number() }),
      invoke: ({ sizes }) => ({ count: sizes.length }),
    });
    const code = await codeTool({ tools: [searchPositions] });

    const result = await code.execute({
      code: `const sizes = ["supramax", "panamax"];
             const params = place => ({ sizes, port: place });
             const counts = [];
             for (const size of sizes) counts.push(await codemode.searchPositions({ sizes: [size], port: "Rotterdam" }));
             return [counts, await codemode.searchPositions(params("Oslo"))];`,
    });

    expect(result).toMatchObject({
      status: "completed",
      value: [[{ count: 1 }, { count: 1 }], { count: 2 }],
    });
  });

  it("still has the tool refuse a value its input does not list, when the script runs", async () => {
    const searchPositions = defineTool({
      name: "searchPositions",
      description: "Find open positions.",
      effects: "read",
      input: z.object({ size: z.enum(["supramax", "panamax"]) }),
      output: z.number(),
      invoke: () => 1,
    });
    const code = await codeTool({ tools: [searchPositions] });

    const result = await code.execute({
      code: `const size = ["capesize"][0]; return await codemode.searchPositions({ size });`,
    });

    expect(result).toMatchObject({
      status: "failed",
      error: { message: expect.stringContaining("Invalid input") },
    });
  });
});

describe("codeTool check", () => {
  const untypedParameter = `const idOf = customer => customer.id; return idOf({ id: "42" });`;
  const wrongType = `const id: number = "42"; return id;`;

  it("accepts a parameter without a type by default and rejects it when strict", async () => {
    const byDefault = await codeTool({ tools: [findCustomer] });
    const strict = await codeTool({ tools: [findCustomer], check: "strict" });

    const accepted = await byDefault.execute({ code: untypedParameter });
    const rejected = await strict.execute({ code: untypedParameter });

    expect(accepted).toMatchObject({ status: "completed", value: "42" });
    expect(rejected).toMatchObject({
      status: "failed",
      error: { message: expect.stringContaining("implicitly has an 'any' type") },
    });
  });

  it("runs a script with a type error when the check is off", async () => {
    const checked = await codeTool({ tools: [findCustomer] });
    const unchecked = await codeTool({ tools: [findCustomer], check: "off" });

    expect((await checked.execute({ code: wrongType })).status).toBe("failed");
    expect(await unchecked.execute({ code: wrongType })).toMatchObject({
      status: "completed",
      value: "42",
    });
  });

  it("takes a compiler of the host's own", async () => {
    const code = await codeTool({ tools: [findCustomer], check: plainJavaScript() });

    const ran = await code.execute({
      code: `const customer = await codemode.crm.find({ id: "42" }); return customer.name;`,
    });
    const typed = await code.execute({ code: wrongType });

    expect(ran).toMatchObject({ status: "completed", value: "Customer 42" });
    expect(typed.status).toBe("failed");
  });
});

describe("terminalApprove", () => {
  it("asks through the terminal code it loads with the first question", async () => {
    const questions: string[] = [];
    const approve = terminalApprove({
      confirm: async (question) => {
        questions.push(question);
        return true;
      },
    });

    const answer = await approve({
      callId: "call-1",
      tool: "crm.rename",
      input: { id: "42" },
      effects: "write",
      effectsSource: "declared",
      labelsSeen: [],
      prompt: "Allow crm.rename to make changes?",
      rule: "ask-before-write",
    });

    expect(answer).toEqual({ kind: "allow" });
    expect(questions).toHaveLength(1);
  });
});

function runStarted(events: RunEvent[]): RunEvent | undefined {
  return events.find((event) => event.type === "run.started");
}
