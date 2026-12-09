import { BRIDGE_FUNCTION_NAME } from "../bridge/protocol.js";
import { buildToolTree, isNamespace, type ToolTree } from "../descriptor/tool-name.js";
import { API_NAME } from "../typegen/typings.js";

/**
 * Wraps a script as a program an executor can evaluate.
 * The script starts on the program's first line, so line numbers in errors match the script.
 */
export function buildProgram(javascript: string, toolNames: string[]): string {
  const api = renderApi(buildToolTree(toolNames.map((name) => [name, name])));
  return `const ${API_NAME} = ${api};(async () => {${javascript}\n})()`;
}

function renderApi(tree: ToolTree<string>): string {
  const members = [...tree].map(([key, node]) => `${JSON.stringify(key)}:${renderMember(node)}`);
  return `{${members.join(",")}}`;
}

function renderMember(node: string | ToolTree<string>): string {
  if (isNamespace(node)) return renderApi(node);
  return `(input = {}) => ${BRIDGE_FUNCTION_NAME}(${JSON.stringify(node)}, input)`;
}
