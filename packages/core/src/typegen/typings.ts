import type { ToolDescriptor, ToolExample } from "../descriptor/descriptor.js";
import { buildToolTree, isNamespace, type ToolTree } from "../descriptor/tool-name.js";
import type { JSONSchema } from "../json.js";
import { docComment, propertyKey, typeFromSchema } from "./json-schema-to-type.js";

/** The global object a script calls tools on. */
export const API_NAME = "codemode";

const INDENT = "  ";

/** The `.d.ts` text the model reads: every tool as a typed, documented function. */
export function generateTypings(tools: ToolDescriptor[]): string {
  const tree = buildToolTree(tools.map((tool) => [tool.name, tool]));
  return `declare const ${API_NAME}: ${renderNamespace(tree, 0)};\n`;
}

function renderNamespace(tree: ToolTree<ToolDescriptor>, depth: number): string {
  const indent = INDENT.repeat(depth + 1);
  const members = [...tree].map(([name, node]) =>
    isNamespace(node)
      ? `${indent}${propertyKey(name)}: ${renderNamespace(node, depth + 1)};`
      : renderTool(name, node, depth + 1),
  );
  return `{\n${members.join("\n\n")}\n${INDENT.repeat(depth)}}`;
}

function renderTool(name: string, tool: ToolDescriptor, depth: number): string {
  const doc = docComment([tool.description, ...(tool.examples ?? []).map(exampleLine)], depth);
  const input = typeFromSchema(tool.input, depth);
  const parameter = needsNoInput(tool.input) ? "input?" : "input";
  const output = outputType(tool, depth);
  return `${doc}${INDENT.repeat(depth)}${propertyKey(name)}(${parameter}: ${input}): Promise<${output}>;`;
}

/**
 * A tool that declares no output still returns something the script must read.
 * `unknown` would make the type check reject every property access on it.
 */
function outputType(tool: ToolDescriptor, depth: number): string {
  return tool.output === undefined ? "any" : typeFromSchema(tool.output, depth);
}

/** An object input without required properties can be left out of the call. */
function needsNoInput(schema: JSONSchema): boolean {
  if (schema === true) return true;
  if (schema === false) return false;
  const isObject =
    schema.type === "object" || (schema.type === undefined && !hasCombinators(schema));
  return isObject && (schema.required ?? []).length === 0;
}

function hasCombinators(schema: Exclude<JSONSchema, boolean>): boolean {
  return [schema.$ref, schema.anyOf, schema.oneOf, schema.allOf, schema.enum, schema.const].some(
    (keyword) => keyword !== undefined,
  );
}

function exampleLine(example: ToolExample): string {
  const call = `@example ${JSON.stringify(example.input)}`;
  return example.output === undefined ? call : `${call} → ${JSON.stringify(example.output)}`;
}
