import type { StandardSchema } from "../descriptor/standard-schema.js";
import type { JSONSchemaObject } from "../json.js";

/** A minimal Standard Schema for tests: it accepts any object and reports the given JSON Schema. */
export function objectSchema<Shape extends object>(
  jsonSchema: JSONSchemaObject = { type: "object" },
): StandardSchema<Shape> {
  return {
    "~standard": {
      version: 1,
      vendor: "lockgate-test",
      validate: (value) =>
        typeof value === "object" && value !== null
          ? { value: value as Shape }
          : { issues: [{ message: "Expected an object." }] },
      jsonSchema: { input: () => jsonSchema, output: () => jsonSchema },
    },
  };
}
