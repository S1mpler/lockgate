import type { JSONSchema, JSONSchemaObject, Json } from "../json.js";
import { allowsNull } from "./nullable-inputs.js";
import { resolveLocalRef } from "./schema-refs.js";
import { type SharedShapes, singular } from "./shared-shapes.js";

const INDENT = "  ";
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** How a schema is written as a type, beyond what the schema says. */
export interface TypeStyle {
  /**
   * A string enum also takes any other string. A script then passes a `string` variable
   * where the schema lists values, and the tool checks the value when it runs.
   */
  openEnums?: boolean;
  /** A required property that may be `null` may also be left out. */
  nullableAsOptional?: boolean;
  /** Prints an object shape that repeats across the API by a name, and declares it once. */
  shapes?: SharedShapes;
  /** What to call the schema's own shape when it has no title, such as "searchPositions result". */
  name?: string;
}

interface Rendering {
  root: JSONSchema;
  depth: number;
  refsBeingResolved: ReadonlySet<string>;
  style: TypeStyle;
  /** What the schema being rendered is called where it is used: a property, a definition. */
  name: string | undefined;
}

/** Any string, written so that TypeScript keeps the listed values next to it in its messages. */
const ANY_OTHER_STRING = "(string & {})";

/** Renders a JSON Schema as TypeScript type text. `depth` is the indentation of the line it starts on. */
export function typeFromSchema(
  schema: JSONSchema | undefined,
  depth = 0,
  style: TypeStyle = {},
): string {
  if (schema === undefined) return "unknown";
  return render(schema, {
    root: schema,
    depth,
    refsBeingResolved: new Set(),
    style,
    name: style.name,
  });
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
  if (schema.enum !== undefined) return renderEnum(schema.enum, rendering);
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

function renderEnum(values: Json[], rendering: Rendering): string {
  const listed = union(values.map((value) => JSON.stringify(value)));
  const takesAnyString =
    rendering.style.openEnums === true && values.some((value) => typeof value === "string");
  return takesAnyString ? `${listed} | ${ANY_OTHER_STRING}` : listed;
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
  const item = { ...rendering, name: singular(rendering.name) };
  return `${group(render(schema.items, item))}[]`;
}

function renderObject(schema: JSONSchemaObject, rendering: Rendering): string {
  const properties = Object.entries(schema.properties ?? {});
  if (properties.length === 0) {
    const extra = schema.additionalProperties;
    return extra !== undefined && extra !== false
      ? `Record<string, ${render(extra, rendering)}>`
      : "Record<string, unknown>";
  }

  const { shapes } = rendering.style;
  if (shapes === undefined) return renderMembers(schema, rendering);

  const standalone = { ...rendering, depth: 0 };
  const { shapes: _unnamed, ...styleWithoutNames } = rendering.style;
  const withoutNames = { ...standalone, style: styleWithoutNames };
  const name = shapes.nameOf(
    renderMembers(schema, withoutNames),
    [typeof schema.title === "string" ? schema.title : undefined, rendering.name],
    () => renderMembers(schema, standalone),
  );
  return name ?? renderMembers(schema, rendering);
}

function renderMembers(schema: JSONSchemaObject, rendering: Rendering): string {
  const indent = INDENT.repeat(rendering.depth + 1);
  const required = new Set(schema.required ?? []);
  const { nullableAsOptional } = rendering.style;
  const members = Object.entries(schema.properties ?? {}).map(([name, property]) => {
    const inner = { ...rendering, depth: rendering.depth + 1, name };
    const mayBeLeftOut =
      !required.has(name) || (nullableAsOptional === true && allowsNull(property, rendering.root));
    return `${propertyDoc(property, inner.depth)}${indent}${propertyKey(name)}${mayBeLeftOut ? "?" : ""}: ${render(property, inner)};`;
  });
  if (allowsExtraKeys(schema)) members.push(`${indent}[key: string]: unknown;`);

  return `{\n${members.join("\n")}\n${INDENT.repeat(rendering.depth)}}`;
}

function allowsExtraKeys(schema: JSONSchemaObject): boolean {
  return schema.additionalProperties !== undefined && schema.additionalProperties !== false;
}

function propertyDoc(property: JSONSchema, depth: number): string {
  if (typeof property === "boolean" || property.description === undefined) return "";
  return docComment([property.description], depth);
}

function renderRef(ref: string, rendering: Rendering): string {
  const target = resolveLocalRef(ref, rendering.root);
  const isRecursive = rendering.refsBeingResolved.has(ref);
  if (target === undefined || isRecursive) return "unknown";

  return render(target.schema, {
    ...rendering,
    name: target.name,
    refsBeingResolved: new Set([...rendering.refsBeingResolved, ref]),
  });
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
