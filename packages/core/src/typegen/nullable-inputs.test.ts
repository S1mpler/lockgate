import { describe, expect, it } from "vitest";
import type { JSONSchema } from "../json.js";
import { allowsNull, fillNulls } from "./nullable-inputs.js";

const FILTER: JSONSchema = {
  type: "object",
  properties: {
    port: { type: "string" },
    size: { anyOf: [{ type: "string" }, { type: "null" }] },
    limit: { type: ["integer", "null"] },
    note: { type: ["string", "null"] },
  },
  required: ["port", "size", "limit"],
};

describe("allowsNull", () => {
  it.each([
    [{ type: "null" }, true],
    [{ type: ["string", "null"] }, true],
    [{ anyOf: [{ type: "string" }, { type: "null" }] }, true],
    [{ enum: ["a", null] }, true],
    [{ const: null }, true],
    [{ $ref: "#/$defs/Maybe", $defs: { Maybe: { type: ["number", "null"] } } }, true],
    [{ type: "string" }, false],
    [{ enum: ["a", "b"] }, false],
    [{}, false],
    [true, false],
  ] as Array<[JSONSchema, boolean]>)("%j is %s", (schema, expected) => {
    expect(allowsNull(schema, schema)).toBe(expected);
  });
});

describe("fillNulls", () => {
  it("gives null to required properties that are left out and may be null", () => {
    expect(fillNulls(FILTER, { port: "Rotterdam" })).toEqual({
      port: "Rotterdam",
      size: null,
      limit: null,
    });
  });

  it("keeps what the input gives, and does not invent a property that must have a value", () => {
    expect(fillNulls(FILTER, { size: "panamax", limit: 0 })).toEqual({ size: "panamax", limit: 0 });
  });

  it("fills objects inside objects, lists and nullable objects", () => {
    const schema: JSONSchema = {
      type: "object",
      properties: {
        filters: { type: "array", items: { $ref: "#/$defs/Filter" } },
        main: { anyOf: [{ $ref: "#/$defs/Filter" }, { type: "null" }] },
      },
      required: ["filters", "main"],
      $defs: { Filter: FILTER },
    };

    expect(fillNulls(schema, { filters: [{ port: "Oslo" }], main: { port: "Riga" } })).toEqual({
      filters: [{ port: "Oslo", size: null, limit: null }],
      main: { port: "Riga", size: null, limit: null },
    });
    expect(fillNulls(schema, { filters: [] })).toEqual({ filters: [], main: null });
  });

  it("leaves an input alone that is not an object, or that no single schema describes", () => {
    const either: JSONSchema = { anyOf: [FILTER, { type: "object", properties: {} }] };

    expect(fillNulls(FILTER, "Rotterdam")).toBe("Rotterdam");
    expect(fillNulls(either, { port: "Rotterdam" })).toEqual({ port: "Rotterdam" });
  });
});
