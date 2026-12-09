import type { ToolDescriptor } from "../descriptor/descriptor.js";

/** Providers accept letters, digits, `_` and `-` in a tool name, up to this length. */
const LONGEST_MODEL_NAME = 64;

/** The name the model calls a tool by directly: the dots of "billing.listInvoices" become "_". */
export function modelNameOf(toolName: string): string {
  return toolName.replaceAll(".", "_");
}

/** The tools the model may also call directly, in the registry's order. */
export function directToolsOf(tools: ToolDescriptor[], codeToolName: string): ToolDescriptor[] {
  const direct = tools.filter((tool) => tool.direct === true);
  assertNamesWork(direct, codeToolName);
  return direct;
}

function assertNamesWork(selected: ToolDescriptor[], codeToolName: string): void {
  const taken = new Map<string, string>([[codeToolName, "the code tool"]]);
  for (const tool of selected) {
    const modelName = modelNameOf(tool.name);
    if (modelName.length > LONGEST_MODEL_NAME) {
      throw new Error(
        `The tool "${tool.name}" cannot be called directly: its name is longer than ${LONGEST_MODEL_NAME} characters. Do not make it direct.`,
      );
    }
    const owner = taken.get(modelName);
    if (owner !== undefined) {
      throw new Error(
        `The tool "${tool.name}" cannot be called directly: the model would call it "${modelName}", the same as ${owner}. Make only one of them direct.`,
      );
    }
    taken.set(modelName, `"${tool.name}"`);
  }
}
