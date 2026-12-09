import type { ToolDescriptor, ToolExample } from "../descriptor/descriptor.js";
import { buildToolTree, isNamespace, type ToolTree } from "../descriptor/tool-name.js";
import type { JSONSchema } from "../json.js";
import { docComment, propertyKey, type TypeStyle, typeFromSchema } from "./json-schema-to-type.js";
import { allowsNull } from "./nullable-inputs.js";
import { SharedShapes } from "./shared-shapes.js";

/** The global object a script calls tools on. */
export const API_NAME = "codemode";

const INDENT = "  ";

/**
 * Names the definition the model already has of a tool, when it has one.
 * Such a tool is rendered without its description and input type, which that definition gives.
 */
export type DefinedElsewhere = (tool: ToolDescriptor) => string | undefined;

export interface TypingsOptions {
  definedElsewhere?: DefinedElsewhere;
  /** How the inputs of the tools are written. Outputs are written as their schemas say. */
  inputs?: Pick<TypeStyle, "openEnums">;
}

/** The `.d.ts` text the model reads: every tool as a typed, documented function. */
export function generateTypings(tools: ToolDescriptor[], options: TypingsOptions = {}): string {
  const tree = buildToolTree(tools.map((tool) => [tool.name, tool]));
  const shapes = new SharedShapes();
  const api = () =>
    renderNamespace(tree, 0, {
      definedElsewhere: options.definedElsewhere ?? (() => undefined),
      inputs: { ...options.inputs, shapes },
      outputs: { shapes },
    });

  api();
  shapes.startNaming();
  const declaration = `declare const ${API_NAME}: ${api()};`;
  return `${[...shapes.declarations, declaration].join("\n\n")}\n`;
}

interface Styles {
  definedElsewhere: DefinedElsewhere;
  inputs: TypeStyle;
  outputs: TypeStyle;
}

function renderNamespace(tree: ToolTree<ToolDescriptor>, depth: number, styles: Styles): string {
  const indent = INDENT.repeat(depth + 1);
  const members = [...tree].map(([name, node]) =>
    isNamespace(node)
      ? `${indent}${propertyKey(name)}: ${renderNamespace(node, depth + 1, styles)};`
      : renderTool(name, node, depth + 1, styles),
  );
  return `{\n${members.join("\n\n")}\n${INDENT.repeat(depth)}}`;
}

function renderTool(name: string, tool: ToolDescriptor, depth: number, styles: Styles): string {
  const definition = styles.definedElsewhere(tool);
  const output = outputType(name, tool, depth, styles.outputs);
  if (definition !== undefined) {
    const doc = docComment([`The tool ${definition}, with the same input.`], depth);
    return `${doc}${INDENT.repeat(depth)}${propertyKey(name)}(input): Promise<${output}>;`;
  }
  const documentation = [tool.description, ...(tool.examples ?? []).map(exampleLine)];
  const doc = docComment(
    documentation.filter((line) => line !== ""),
    depth,
  );
  const style = { ...styles.inputs, nullableAsOptional: tool.nullMeansUnused === true };
  const input = typeFromSchema(tool.input, depth, { ...style, name: `${name} input` });
  const parameter = needsNoInput(tool.input, style) ? "input?" : "input";
  return `${doc}${INDENT.repeat(depth)}${propertyKey(name)}(${parameter}: ${input}): Promise<${output}>;`;
}

/**
 * A tool that declares no output still returns something the script must read.
 * `unknown` would make the type check reject every property access on it.
 */
function outputType(name: string, tool: ToolDescriptor, depth: number, style: TypeStyle): string {
  if (tool.output === undefined) return "any";
  return typeFromSchema(tool.output, depth, { ...style, name: `${name} result` });
}

/** An object input without properties the call must give can be left out of the call. */
function needsNoInput(schema: JSONSchema, style: TypeStyle): boolean {
  if (schema === true) return true;
  if (schema === false) return false;
  const isObject =
    schema.type === "object" || (schema.type === undefined && !hasCombinators(schema));
  const mustBeGiven = (schema.required ?? []).filter((name) => {
    const property = schema.properties?.[name];
    const mayBeLeftOut =
      style.nullableAsOptional === true && property !== undefined && allowsNull(property, schema);
    return !mayBeLeftOut;
  });
  return isObject && mustBeGiven.length === 0;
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
