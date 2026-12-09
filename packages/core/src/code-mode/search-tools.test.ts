import { describe, expect, it } from "vitest";
import { defineTool } from "../descriptor/define-tool.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { objectSchema } from "../test-support/schema.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeResult, codeMode } from "./code-mode.js";

function readTool(name: string, description: string, invoke: () => unknown): ToolDescriptor {
  return defineTool({
    name,
    description,
    effects: "read",
    input: objectSchema({
      type: "object",
      properties: { customerId: { type: "string" } },
      required: ["customerId"],
    }),
    invoke,
  });
}

async function searchCodeMode() {
  const registry = await createRegistry([
    readTool("billing.listInvoices", "List the invoices of a customer.", () => [{ amount: 7_000 }]),
    readTool("billing.getBalance", "The open balance of a customer.", () => 900),
    readTool("crm.getCustomer", "Get a customer by id.", () => ({ name: "Acme" })),
  ]);
  const code = codeMode({
    registry,
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
    prompt: { discovery: "search" },
  });
  return { code, registry };
}

function completedValue(result: CodeResult): unknown {
  if (result.status !== "completed") throw new Error(JSON.stringify(result, null, 2));
  return result.value;
}

describe("search mode", () => {
  it("shows the namespaces and searchTools instead of every tool's types", async () => {
    const { code } = await searchCodeMode();

    expect(code.description).toContain("The API has 3 tools.");
    expect(code.description).toContain("billing (2), crm (1)");
    expect(code.description).toContain("searchTools(input: {");
    expect(code.description).not.toContain("listInvoices");
    expect(code.typings).not.toContain("getCustomer");
  });

  it("gives the script the declarations of the tools that match", async () => {
    const { code } = await searchCodeMode();

    const found = completedValue(
      await code.execute({ code: `return await codemode.searchTools({ query: "invoices" });` }),
    );

    expect(found).toContain("listInvoices(input: {");
    expect(found).toContain("List the invoices of a customer.");
    expect(found).not.toContain("getCustomer");
  });

  it("calls tools the prompt did not show", async () => {
    const { code } = await searchCodeMode();

    const value = completedValue(
      await code.execute({
        code: `return await codemode.billing.listInvoices({ customerId: "acme" });`,
      }),
    );

    expect(value).toEqual([{ amount: 7_000 }]);
  });

  it("names the namespaces when nothing matches", async () => {
    const { code } = await searchCodeMode();

    const found = completedValue(
      await code.execute({ code: `return await codemode.searchTools({ query: "weather" });` }),
    );

    expect(found).toBe('No tool matches "weather". Try other words, or a namespace: billing, crm.');
  });

  it("records the search in the journal like any tool call", async () => {
    const { code } = await searchCodeMode();

    const result = await code.execute({
      code: `return await codemode.searchTools({ query: "balance", limit: 1 });`,
    });

    expect(result.journal.events).toContainEqual(
      expect.objectContaining({
        type: "tool.requested",
        tool: "searchTools",
        input: { query: "balance", limit: 1 },
      }),
    );
  });

  it("refuses a host tool that takes the name searchTools", async () => {
    const registry = await createRegistry([readTool("searchTools", "", () => null)]);
    const code = codeMode({
      registry,
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
      prompt: { discovery: "search" },
    });

    expect(() => code.description).toThrow(/uses the name searchTools/);
  });
});
