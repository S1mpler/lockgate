import { describe, expect, it } from "vitest";
import { typeFromSchema } from "./json-schema-to-type.js";

describe("typeFromSchema", () => {
  it("renders unknown for a missing or empty schema", () => {
    expect(typeFromSchema(undefined)).toBe("unknown");
    expect(typeFromSchema({})).toBe("unknown");
    expect(typeFromSchema(true)).toBe("unknown");
    expect(typeFromSchema(false)).toBe("never");
  });

  it("renders primitives", () => {
    expect(typeFromSchema({ type: "string" })).toBe("string");
    expect(typeFromSchema({ type: "integer" })).toBe("number");
    expect(typeFromSchema({ type: "boolean" })).toBe("boolean");
    expect(typeFromSchema({ type: ["string", "null"] })).toBe("string | null");
  });

  it("renders literals and enums", () => {
    expect(typeFromSchema({ const: "open" })).toBe('"open"');
    expect(typeFromSchema({ enum: ["open", "paid", 3] })).toBe('"open" | "paid" | 3');
  });

  it("renders an object with required, optional and documented properties", () => {
    const type = typeFromSchema({
      type: "object",
      properties: {
        imo: { type: "string", description: "IMO number" },
        "open-date": { type: "string" },
      },
      required: ["imo"],
    });

    expect(type).toBe(
      ["{", "  /** IMO number */", "  imo: string;", '  "open-date"?: string;', "}"].join("\n"),
    );
  });

  it("renders nested objects with deeper indentation", () => {
    const type = typeFromSchema({
      type: "object",
      properties: { owner: { type: "object", properties: { name: { type: "string" } } } },
    });

    expect(type).toBe(["{", "  owner?: {", "    name?: string;", "  };", "}"].join("\n"));
  });

  it("renders arrays, and groups unions inside them", () => {
    expect(typeFromSchema({ type: "array", items: { type: "string" } })).toBe("string[]");
    expect(typeFromSchema({ type: "array", items: { type: ["string", "number"] } })).toBe(
      "(string | number)[]",
    );
    expect(typeFromSchema({ type: "array" })).toBe("unknown[]");
    expect(typeFromSchema({ prefixItems: [{ type: "string" }, { type: "number" }] })).toBe(
      "[string, number]",
    );
  });

  it("renders maps and open objects", () => {
    expect(typeFromSchema({ type: "object" })).toBe("Record<string, unknown>");
    expect(typeFromSchema({ type: "object", additionalProperties: { type: "number" } })).toBe(
      "Record<string, number>",
    );
    expect(
      typeFromSchema({
        type: "object",
        properties: { id: { type: "string" } },
        additionalProperties: true,
      }),
    ).toBe(["{", "  id?: string;", "  [key: string]: unknown;", "}"].join("\n"));
  });

  it("renders unions and intersections", () => {
    expect(typeFromSchema({ anyOf: [{ type: "string" }, { type: "null" }] })).toBe("string | null");
    expect(typeFromSchema({ allOf: [{ type: "string" }, { enum: ["a", "b"] }] })).toBe(
      'string & ("a" | "b")',
    );
  });

  it("follows local references and stops at recursion", () => {
    const tree = {
      $ref: "#/$defs/node",
      $defs: {
        node: {
          type: "object",
          properties: { children: { type: "array", items: { $ref: "#/$defs/node" } } },
        },
      },
    };

    expect(typeFromSchema(tree)).toBe(["{", "  children?: unknown[];", "}"].join("\n"));
    expect(typeFromSchema({ $ref: "https://example.com/schema.json" })).toBe("unknown");
  });
});
