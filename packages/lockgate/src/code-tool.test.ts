import { fakeExecutor } from "@forceps/lockgate-testkit";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { allow, codeTool, defineTool, type RunEvent } from "./index.js";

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

  it("applies the default policy: a write waits for a person", async () => {
    const code = await codeTool({ tools: [renameCustomer] });

    const result = await code.execute({ code: `return await codemode.crm.rename({ id: "42" });` });

    expect(result).toMatchObject({ status: "suspended", pending: { rule: "ask-before-write" } });
  });

  it("takes an executor, a policy and the other options of codeMode in place of the defaults", async () => {
    const events: string[] = [];
    const code = await codeTool({
      tools: [renameCustomer],
      executor: fakeExecutor(),
      policy: [allow("crm.*")],
      onEvent: (event) => events.push(event.type),
    });

    const result = await code.execute({ code: `return await codemode.crm.rename({ id: "42" });` });

    expect(result).toMatchObject({ status: "completed", value: "renamed" });
    expect(runStarted(result.journal.events)).toMatchObject({ executor: "fake" });
    expect(events).toContain("run.completed");
  });
});

function runStarted(events: RunEvent[]): RunEvent | undefined {
  return events.find((event) => event.type === "run.started");
}
