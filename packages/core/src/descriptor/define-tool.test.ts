import { describe, expect, expectTypeOf, it } from "vitest";
import { objectSchema } from "../test-support/schema.js";
import { defineTool } from "./define-tool.js";
import type { CallContext, ToolDescriptor } from "./descriptor.js";

const ctx: CallContext<{ customerId: string }> = {
  runId: "run",
  callId: "call-1",
  idempotencyKey: "run/call-1",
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

    const asTheRegistrySeesIt: ToolDescriptor = tool;

    await expect(tool.invoke({ a: 1 }, ctx)).resolves.toEqual({ a: 1 });
    await expect(asTheRegistrySeesIt.invoke("not an object", ctx)).rejects.toThrow(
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

  it("keeps the types of its schemas and host context", () => {
    const tool = defineTool({
      name: "billing.total",
      description: "",
      effects: "read",
      input: objectSchema<{ customerId: string }>(),
      output: objectSchema<{ total: number }>(),
      invoke: ({ customerId }, { context }: CallContext<{ tenant: string }>) => ({
        total: customerId.length + context.tenant.length,
      }),
    });

    expectTypeOf(tool.invoke).parameter(0).toEqualTypeOf<{ customerId: string }>();
    expectTypeOf(tool.invoke).parameter(1).toEqualTypeOf<CallContext<{ tenant: string }>>();
    expectTypeOf(tool.invoke).returns.resolves.toEqualTypeOf<{ total: number }>();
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
