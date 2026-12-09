import {
  type CodeTool,
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "./fake-executor.js";

/**
 * A small host for adapter tests: one tool that reads, one that writes, and a record of what ran.
 * The model may also call both tools directly.
 */
export interface CrmHost {
  code: CodeTool;
  /** The names of the tools that really ran, in order. */
  invoked: string[];
  /** The host context each tool call received. */
  contexts: unknown[];
}

export async function crmHost(onInvoke?: (tool: string) => void): Promise<CrmHost> {
  const invoked: string[] = [];
  const contexts: unknown[] = [];
  const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    direct: true,
    invoke: async (_input, { context }) => {
      invoked.push(name);
      contexts.push(context);
      onInvoke?.(name);
      return `${name} done`;
    },
  });
  const code = codeMode({
    registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
    sandbox: { executor: fakeExecutor() },
    rules: defaultRules(),
  });
  return { code, invoked, contexts };
}
