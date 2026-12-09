import { describe, expect, it } from "vitest";
import { objectSchema } from "../test-support/schema.js";
import { defineTool } from "./define-tool.js";
import type { CallContext } from "./descriptor.js";

const ctx: CallContext = {
  runId: "run",
  callId: "call-1",
  signal: new AbortController().signal,
  context: { customerId: "c-7" },
};

describe("defineTool", () => {
  it("stores JSON Schema and marks the effect as declared by the host", () => {
    const tool = defineTool({
      name: "billing.listInvoices",
      description: "List invoices.",
      effects: "read",
      input: objectSchema({ type: "object", properties: { limit: { type: "number" } } }),
      output: objectSchema({ type: "object", properties: { total: { type: "number" } } }),
      invoke: () => ({ total: 3 }),
    });

    expect(tool.input).toEqual({ type: "object", properties: { limit: { type: "number" } } });
    expect(tool.output).toEqual({ type: "object", properties: { total: { type: "number" } } });
    expect(tool.outputSource).toBe("declared");
    expect(tool.effectsSource).toBe("declared");
  });

  it("validates the input before it invokes", async () => {
    const tool = defineTool({
      name: "echo",
      description: "",
      effects: "read",
      input: objectSchema(),
      invoke: (input) => input,
    });

    await expect(tool.invoke({ a: 1 }, ctx)).resolves.toEqual({ a: 1 });
    await expect(tool.invoke("not an object", ctx)).rejects.toThrow(
      "Invalid input: Expected an object.",
    );
  });

  it("hands the host context to invoke", async () => {
    const tool = defineTool({
      name: "whoami",
      description: "",
      effects: "read",
      input: objectSchema(),
      invoke: (_input, { context }: CallContext<{ customerId: string }>) => context.customerId,
    });

    await expect(tool.invoke({}, ctx)).resolves.toBe("c-7");
  });

  it("rejects a schema library that cannot produce JSON Schema", () => {
    const { jsonSchema: _removed, ...standard } = objectSchema()["~standard"];
    const withoutJsonSchema = { "~standard": standard };

    expect(() =>
      defineTool({
        name: "echo",
        description: "",
        effects: "read",
        input: withoutJsonSchema,
        invoke: () => null,
      }),
    ).toThrow(/cannot produce JSON Schema/);
  });

  it("rejects an invalid name", () => {
    expect(() =>
      defineTool({
        name: "not valid",
        description: "",
        effects: "read",
        input: objectSchema(),
        invoke: () => null,
      }),
    ).toThrow(/Invalid tool name/);
  });
});
