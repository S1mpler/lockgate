import type { JSONSchema } from "@forceps/lockgate-core";
import type { OpenApiDocument, Reference } from "./document.js";

/** OpenAPI keywords that are not JSON Schema and mean nothing to a script. */
const OPENAPI_ONLY = new Set(["nullable", "discriminator", "xml", "externalDocs", "example"]);

export function isReference(value: unknown): value is Reference {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "$ref") === "string"
  );
}

/** Follows a `$ref` inside the document. A value that is not a reference comes back as it is. */
export function resolve<T>(document: OpenApiDocument, value: T | Reference): T {
  let current: unknown = value;
  const seen = new Set<string>();
  while (isReference(current)) {
    if (seen.has(current.$ref))
      throw new Error(`The reference "${current.$ref}" points to itself.`);
    seen.add(current.$ref);
    current = pointerTarget(document, current.$ref);
  }
  return current as T;
}

/**
 * The JSON Schema of an OpenAPI schema, with every local `$ref` inlined so the schema stands alone.
 * A schema that contains itself is cut at the second visit: the inner copy accepts any value.
 */
export function toJsonSchema(document: OpenApiDocument, schema: unknown): JSONSchema {
  return inline(document, schema, []) as JSONSchema;
}

function inline(document: OpenApiDocument, value: unknown, path: string[]): unknown {
  if (Array.isArray(value)) return value.map((item) => inline(document, item, path));
  if (typeof value !== "object" || value === null) return value;

  if (isReference(value)) {
    if (path.includes(value.$ref)) return { description: `Recursive: see ${value.$ref}.` };
    return inline(document, pointerTarget(document, value.$ref), [...path, value.$ref]);
  }

  const record = value as Record<string, unknown>;
  const schema: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    if (OPENAPI_ONLY.has(key)) continue;
    schema[key] =
      key === "properties" ? inlineEach(document, child, path) : inline(document, child, path);
  }
  return record.nullable === true ? withNull(schema) : schema;
}

/** `properties` maps names to schemas. A property named like a keyword is still a schema. */
function inlineEach(document: OpenApiDocument, properties: unknown, path: string[]): unknown {
  if (typeof properties !== "object" || properties === null) return properties;
  return Object.fromEntries(
    Object.entries(properties).map(([name, schema]) => [name, inline(document, schema, path)]),
  );
}

/** OpenAPI 3.0's `nullable: true` as JSON Schema. */
function withNull(schema: Record<string, unknown>): Record<string, unknown> {
  const { type } = schema;
  if (typeof type === "string") return { ...schema, type: [type, "null"] };
  if (Array.isArray(type)) return { ...schema, type: [...type, "null"] };
  return { anyOf: [schema, { type: "null" }] };
}

function pointerTarget(document: OpenApiDocument, ref: string): unknown {
  if (!ref.startsWith("#/")) {
    throw new Error(
      `The reference "${ref}" points outside the document. Bundle the document into one file first.`,
    );
  }
  let target: unknown = document;
  for (const token of ref.slice(2).split("/")) {
    const key = decodeURIComponent(token).replaceAll("~1", "/").replaceAll("~0", "~");
    target = typeof target === "object" && target !== null ? Reflect.get(target, key) : undefined;
    if (target === undefined) throw new Error(`The reference "${ref}" points to nothing.`);
  }
  return target;
}
