import type { JSONSchema, JSONSchemaObject, Json } from "../json.js";
import { resolveLocalRef } from "./schema-refs.js";

/** Whether `null` is a value the schema names, directly or through a ref or a union. */
export function allowsNull(schema: JSONSchema, root: JSONSchema): boolean {
  return allowsNullWithin(schema, root, new Set());
}

function allowsNullWithin(schema: JSONSchema, root: JSONSchema, visited: Set<string>): boolean {
  if (typeof schema === "boolean") return false;
  if (schema.$ref !== undefined) {
    const target = visited.has(schema.$ref) ? undefined : resolveLocalRef(schema.$ref, root);
    return (
      target !== undefined &&
      allowsNullWithin(target.schema, root, new Set([...visited, schema.$ref]))
    );
  }
  if (schema.const !== undefined) return schema.const === null;
  if (schema.enum !== undefined) return schema.enum.includes(null);
  const alternatives = schema.anyOf ?? schema.oneOf;
  if (alternatives !== undefined) {
    return alternatives.some((alternative) => allowsNullWithin(alternative, root, visited));
  }
  return Array.isArray(schema.type) ? schema.type.includes("null") : schema.type === "null";
}

/**
 * Gives `null` to every required property the input leaves out and the schema lets be null.
 * Schemas written for strict providers require every property and take `null` for "not used";
 * with this a script names only the properties it uses.
 */
export function fillNulls(schema: JSONSchema, input: Json): Json {
  return fill(schema, input, schema);
}

function fill(schema: JSONSchema, value: Json, root: JSONSchema): Json {
  if (value === null || typeof value !== "object") return value;
  const fitting = schemaFor(value, schema, root);
  if (fitting === undefined) return value;

  if (Array.isArray(value)) {
    const { items } = fitting;
    return items === undefined ? value : value.map((item) => fill(items, item, root));
  }
  const filled: { [key: string]: Json } = { ...value };
  const required = new Set(fitting.required ?? []);
  for (const [name, property] of Object.entries(fitting.properties ?? {})) {
    const given = value[name];
    if (given !== undefined) filled[name] = fill(property, given, root);
    else if (required.has(name) && allowsNull(property, root)) filled[name] = null;
  }
  return filled;
}

/** The schema that describes an object or an array: the schema itself, its ref, or the one alternative that fits. */
function schemaFor(
  value: Json[] | { [key: string]: Json },
  schema: JSONSchema,
  root: JSONSchema,
  depth = 0,
): JSONSchemaObject | undefined {
  const DEEPEST_REF_CHAIN = 16;
  if (typeof schema === "boolean" || depth > DEEPEST_REF_CHAIN) return undefined;
  if (schema.$ref !== undefined) {
    const target = resolveLocalRef(schema.$ref, root);
    return target && schemaFor(value, target.schema, root, depth + 1);
  }
  const alternatives = schema.anyOf ?? schema.oneOf;
  if (alternatives === undefined) return schema;

  const kind = Array.isArray(value) ? "array" : "object";
  const fitting = alternatives
    .map((alternative) => schemaFor(value, alternative, root, depth + 1))
    .filter((alternative) => alternative !== undefined && kindOf(alternative) === kind);
  return fitting.length === 1 ? fitting[0] : undefined;
}

function kindOf(schema: JSONSchemaObject): string | undefined {
  if (typeof schema.type === "string") return schema.type;
  if (schema.properties !== undefined) return "object";
  if (schema.items !== undefined) return "array";
  return undefined;
}
