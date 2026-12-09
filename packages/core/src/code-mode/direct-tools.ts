import type { ToolDescriptor } from "../descriptor/descriptor.js";

/**
 * Which tools the model may also call directly, next to the code tool:
 * every tool, the tools and namespaces with these names, or the tools a function picks.
 */
export type DirectSelection = "all" | readonly string[] | ((tool: ToolDescriptor) => boolean);

/** Providers accept letters, digits, `_` and `-` in a tool name, up to this length. */
const LONGEST_MODEL_NAME = 64;

/** The name the model calls a tool by directly: the dots of "billing.listInvoices" become "_". */
export function modelNameOf(toolName: string): string {
  return toolName.replaceAll(".", "_");
}

/** The tools of the selection, in the registry's order. */
export function selectDirect(
  tools: ToolDescriptor[],
  selection: DirectSelection | undefined,
  codeToolName: string,
): ToolDescriptor[] {
  if (selection === undefined) return [];
  const selected = tools.filter(matcherOf(tools, selection));
  assertNamesWork(selected, codeToolName);
  return selected;
}

function matcherOf(
  tools: ToolDescriptor[],
  selection: DirectSelection,
): (tool: ToolDescriptor) => boolean {
  if (selection === "all") return () => true;
  if (typeof selection === "function") return selection;

  const isSelected = (tool: ToolDescriptor, entry: string) =>
    tool.name === entry || tool.name.startsWith(`${entry}.`);
  const unknown = selection.find((entry) => !tools.some((tool) => isSelected(tool, entry)));
  if (unknown !== undefined) {
    throw new Error(
      `"direct" names "${unknown}", and the registry has no tool or namespace of that name.`,
    );
  }
  return (tool) => selection.some((entry) => isSelected(tool, entry));
}

function assertNamesWork(selected: ToolDescriptor[], codeToolName: string): void {
  const taken = new Map<string, string>([[codeToolName, "the code tool"]]);
  for (const tool of selected) {
    const modelName = modelNameOf(tool.name);
    if (modelName.length > LONGEST_MODEL_NAME) {
      throw new Error(
        `The tool "${tool.name}" cannot be called directly: its name is longer than ${LONGEST_MODEL_NAME} characters. Leave it out of "direct".`,
      );
    }
    const owner = taken.get(modelName);
    if (owner !== undefined) {
      throw new Error(
        `The tool "${tool.name}" cannot be called directly: the model would call it "${modelName}", the same as ${owner}. Leave one of them out of "direct".`,
      );
    }
    taken.set(modelName, `"${tool.name}"`);
  }
}
