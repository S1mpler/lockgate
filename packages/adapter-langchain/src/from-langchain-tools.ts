import {
  type FrameworkTool,
  type FrameworkToolsOptions,
  frameworkTools,
  type JSONSchema,
  type ToolSource,
} from "@forceps/lockgate-core";
import type { ToolRunnableConfig } from "@langchain/core/tools";
import { toJsonSchema } from "@langchain/core/utils/json_schema";

export type FromLangChainToolsOptions = FrameworkToolsOptions;

/** What lockgate reads of a LangChain tool. Every tool made by `tool()` or a `StructuredTool` class fits. */
export interface LangChainTool {
  name: string;
  description: string;
  /** A Zod schema or a JSON schema. */
  schema: unknown;
  invoke(input: never, config?: ToolRunnableConfig): Promise<unknown>;
}

type Invoke = (input: unknown, config: ToolRunnableConfig) => Promise<unknown>;

/**
 * The tools your LangChain or LangGraph application already has, as lockgate tools: put the
 * result into `createRegistry`. Each tool keeps its name, description, schema and function.
 *
 * A tool counts as a write until `reads` or `destructive` names it, by the tool's `name`.
 * The tool is invoked with the run's abort signal and the host context as `context`.
 * LangChain validates the input against the tool's schema.
 *
 * Give the model the code tool in place of these tools, not next to them.
 * A tool the model calls on its own passes no policy.
 */
export function fromLangChainTools(
  tools: ReadonlyArray<LangChainTool>,
  options: FromLangChainToolsOptions,
): ToolSource {
  return frameworkTools("LangChain", () => ({ tools: tools.map(frameworkToolOf) }), options);
}

function frameworkToolOf(tool: LangChainTool): FrameworkTool {
  const invoke = tool.invoke.bind(tool) as Invoke;
  return {
    name: tool.name,
    description: tool.description,
    input: toJsonSchema(tool.schema as Parameters<typeof toJsonSchema>[0]) as JSONSchema,
    invoke: (input, ctx) =>
      invoke(input, {
        signal: ctx.signal,
        ...(ctx.context !== undefined && { context: ctx.context as Record<string, unknown> }),
      }),
  };
}
