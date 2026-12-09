import type { JSONSchema, JSONSchemaObject } from "../json.js";

const INDENT = "  ";
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

interface Rendering {
  root: JSONSchema;
  depth: number;
  refsBeingResolved: ReadonlySet<string>;
}

/** Renders a JSON Schema as TypeScript type text. `depth` is the indentation of the line it starts on. */
export function typeFromSchema(schema: JSONSchema | undefined, depth = 0): string {
  if (schema === undefined) return "unknown";
  return render(schema, { root: schema, depth, refsBeingResolved: new Set() });
}

export function docComment(lines: string[], depth: number): string {
  const indent = INDENT.repeat(depth);
  const safe = lines
    .flatMap((line) => line.split("\n"))
    .map((line) => line.replaceAll("*/", "*\\/"));
  if (safe.length === 0) return "";
  if (safe.length === 1) return `${indent}/** ${safe[0]} */\n`;
  return `${indent}/**\n${safe.map((line) => `${indent} * ${line}`).join("\n")}\n${indent} */\n`;
}

export function propertyKey(name: string): string {
  return IDENTIFIER.test(name) ? name : JSON.stringify(name);
}

function render(schema: JSONSchema, rendering: Rendering): string {
  if (schema === true) return "unknown";
  if (schema === false) return "never";

  if (schema.$ref !== undefined) return renderRef(schema.$ref, rendering);
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum !== undefined) return union(schema.enum.map((value) => JSON.stringify(value)));
  if (schema.anyOf !== undefined) return union(renderAll(schema.anyOf, rendering));
  if (schema.oneOf !== undefined) return union(renderAll(schema.oneOf, rendering));
  if (schema.allOf !== undefined) return renderAll(schema.allOf, rendering).map(group).join(" & ");

  if (Array.isArray(schema.type)) {
    return union(schema.type.map((type) => renderTyped({ ...schema, type }, type, rendering)));
  }
  return renderTyped(schema, schema.type ?? impliedType(schema), rendering);
}

function renderTyped(
  schema: JSONSchemaObject,
  type: string | undefined,
  rendering: Rendering,
): string {
  switch (type) {
    case "string":
      return "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array":
      return renderArray(schema, rendering);
    case "object":
      return renderObject(schema, rendering);
    default:
      return "unknown";
  }
}

function impliedType(schema: JSONSchemaObject): string | undefined {
  if (schema.properties !== undefined || schema.additionalProperties !== undefined) return "object";
  if (schema.items !== undefined || schema.prefixItems !== undefined) return "array";
  return undefined;
}

function renderArray(schema: JSONSchemaObject, rendering: Rendering): string {
  if (schema.prefixItems !== undefined) {
    return `[${renderAll(schema.prefixItems, rendering).join(", ")}]`;
  }
  if (schema.items === undefined) return "unknown[]";
  return `${group(render(schema.items, rendering))}[]`;
}

function renderObject(schema: JSONSchemaObject, rendering: Rendering): string {
  const properties = Object.entries(schema.properties ?? {});
  const extra = schema.additionalProperties;
  const allowsExtraKeys = extra !== undefined && extra !== false;

  if (properties.length === 0) {
    return allowsExtraKeys
      ? `Record<string, ${render(extra, rendering)}>`
      : "Record<string, unknown>";
  }

  const inner = { ...rendering, depth: rendering.depth + 1 };
  const indent = INDENT.repeat(inner.depth);
  const required = new Set(schema.required ?? []);
  const members = properties.map(([name, property]) => {
    const optional = required.has(name) ? "" : "?";
    return `${propertyDoc(property, inner.depth)}${indent}${propertyKey(name)}${optional}: ${render(property, inner)};`;
  });
  if (allowsExtraKeys) members.push(`${indent}[key: string]: unknown;`);

  return `{\n${members.join("\n")}\n${INDENT.repeat(rendering.depth)}}`;
}

function propertyDoc(property: JSONSchema, depth: number): string {
  if (typeof property === "boolean" || property.description === undefined) return "";
  return docComment([property.description], depth);
}

function renderRef(ref: string, rendering: Rendering): string {
  const target = resolveLocalRef(ref, rendering.root);
  const isRecursive = rendering.refsBeingResolved.has(ref);
  if (target === undefined || isRecursive) return "unknown";

  return render(target, {
    ...rendering,
    refsBeingResolved: new Set([...rendering.refsBeingResolved, ref]),
  });
}

function resolveLocalRef(ref: string, root: JSONSchema): JSONSchema | undefined {
  const match = /^#\/(\$defs|definitions)\/(.+)$/.exec(ref);
  if (match === null || typeof root === "boolean") return undefined;
  const [, keyword, name] = match as unknown as [string, "$defs" | "definitions", string];
  return root[keyword]?.[name];
}

function renderAll(schemas: JSONSchema[], rendering: Rendering): string[] {
  return schemas.map((schema) => render(schema, rendering));
}

function union(types: string[]): string {
  const unique = [...new Set(types)];
  return unique.length === 0 ? "never" : unique.map(group).join(" | ");
}

function group(type: string): string {
  const isCompound = type.includes(" | ") || type.includes(" & ");
  const isAlreadyWrapped = type.startsWith("{") || type.startsWith("[");
  return isCompound && !isAlreadyWrapped ? `(${type})` : type;
}
