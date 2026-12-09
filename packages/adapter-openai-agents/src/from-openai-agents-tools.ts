import {
  type FrameworkTool,
  type FrameworkToolsFound,
  type FrameworkToolsOptions,
  frameworkTools,
  type JSONSchema,
  type ToolSource,
} from "@forceps/lockgate-core";
import { type FunctionTool, RunContext, type Tool } from "@openai/agents";

export type FromOpenAIAgentsToolsOptions = FrameworkToolsOptions;

/**
 * The function tools your OpenAI Agents SDK application already has, as lockgate tools: put
 * the result into `createRegistry`. Each tool keeps its name, description, schemas and function.
 *
 * A tool counts as a write until `reads` or `destructive` names it, by the tool's `name`.
 * Hosted, computer, shell and patch tools are left out, with a warning.
 * The tool is invoked with a `RunContext` that holds the host context, and the run's abort signal.
 * A tool's own `needsApproval` is not read: lockgate's policy decides about every call.
 *
 * The SDK turns an error a tool throws into text for the model, so the script receives that
 * text as the tool's result. Make the tool with `errorFunction: null` to fail the call instead.
 *
 * Give the agent the code tool in place of these tools, not next to them.
 * A tool the model calls on its own passes no policy.
 */
export function fromOpenAIAgentsTools<Context = unknown>(
  tools: ReadonlyArray<Tool<Context>>,
  options: FromOpenAIAgentsToolsOptions,
): ToolSource {
  return frameworkTools("OpenAI Agents", () => find(tools), options);
}

function find<Context>(tools: ReadonlyArray<Tool<Context>>): FrameworkToolsFound {
  return {
    tools: tools.filter(isFunctionTool).map(frameworkToolOf),
    skipped: tools
      .filter((tool) => !isFunctionTool(tool))
      .map((tool) => ({ name: tool.name, reason: `it is a ${tool.type} tool, not a function` })),
  };
}

function isFunctionTool<Context>(tool: Tool<Context>): tool is FunctionTool<Context> {
  return tool.type === "function";
}

function frameworkToolOf<Context>(tool: FunctionTool<Context>): FrameworkTool {
  return {
    name: tool.name,
    description: tool.description,
    input: tool.parameters as JSONSchema,
    ...(tool.outputSchema !== undefined && { output: tool.outputSchema as JSONSchema }),
    invoke: (input, ctx) =>
      tool.invoke(new RunContext(ctx.context as Context), JSON.stringify(input), {
        signal: ctx.signal,
      }),
  };
}
