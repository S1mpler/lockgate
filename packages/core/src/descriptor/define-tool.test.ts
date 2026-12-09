import { describe, expect, expectTypeOf, it } from "vitest";
import { objectSchema } from "../test-support/schema.js";
import { defineTool } from "./define-tool.js";
import type { CallContext, ToolDescriptor } from "./descriptor.js";
import { type StandardSchema, withJsonSchema } from "./standard-schema.js";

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

describe("withJsonSchema", () => {
  const validatesOnly: StandardSchema<{ port: string }> = {
    "~standard": {
      version: 1,
      vendor: "validates-only",
      validate: (value) =>
        typeof value === "object" && value !== null && "port" in value
          ? { value: value as { port: string } }
          : { issues: [{ message: "Expected a port." }] },
    },
  };
  const PORT = { type: "object", properties: { port: { type: "string" } }, required: ["port"] };

  it("says how to give the JSON Schema when the schema cannot produce it", () => {
    const define = () =>
      defineTool({
        name: "search",
        description: "",
        effects: "read",
        input: validatesOnly,
        invoke: () => null,
      });

    expect(define).toThrow(
      'The "validates-only" schema cannot produce JSON Schema. Use a library version that implements Standard JSON Schema, or give the JSON Schema yourself with withJsonSchema(schema, jsonSchema).',
    );
  });

  it("gives a schema that only validates its JSON Schema, and keeps its validation and types", async () => {
    const tool = defineTool({
      name: "search",
      description: "",
      effects: "read",
      input: withJsonSchema(validatesOnly, PORT),
      invoke: (input) => input.port,
    });

    expect(tool.input).toEqual(PORT);
    await expect(tool.invoke({ port: "Rotterdam" }, ctx)).resolves.toBe("Rotterdam");
    await expect(tool.invoke({} as never, ctx)).rejects.toThrow("Invalid input: Expected a port.");
  });
});

describe("defineTool with forModel", () => {
  it("carries what the model reads of the output", () => {
    const tool = defineTool({
      name: "search",
      description: "",
      effects: "read",
      input: objectSchema<{ port: string }>(),
      output: objectSchema<{ rows: number[] }>(),
      invoke: () => ({ rows: [1, 2, 3] }),
      forModel: (output, input) => `${output.rows.length} rows in ${input.port}`,
    });

    expect(tool.forModel?.({ rows: [1, 2, 3] }, { port: "Rotterdam" })).toBe("3 rows in Rotterdam");
  });
});
