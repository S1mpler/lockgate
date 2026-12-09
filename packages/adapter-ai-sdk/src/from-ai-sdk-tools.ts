import {
  type CallContext,
  type FrameworkTool,
  type FrameworkToolsFound,
  type FrameworkToolsOptions,
  frameworkTools,
  type JSONSchema,
  type SkippedTool,
  type ToolSource,
} from "@forceps/lockgate-core";
import { asSchema, type Tool, type ToolExecutionOptions } from "ai";

export type FromAiSdkToolsOptions = FrameworkToolsOptions;

/**
 * The tools your AI SDK application already has, as lockgate tools: put the result into
 * `createRegistry`. Each tool keeps its description, schemas and `execute`.
 *
 * A tool counts as `"write"` until `effects` says otherwise, by its key in `tools`.
 * A tool without `execute` and a tool of the model's provider are left out, with a warning.
 * `execute` receives the call's id, the run's abort signal and the host context as `context`;
 * `messages` is empty, because a script calls the tool, not a model turn.
 * A tool's own `needsApproval` is not read: lockgate's policy decides about every call.
 *
 * Give the model the code tool in place of these tools, not next to them.
 * A tool the model calls on its own passes no policy.
 */
export function fromAiSdkTools(
  tools: Record<string, Tool>,
  options: FromAiSdkToolsOptions,
): ToolSource {
  return frameworkTools("AI SDK", () => find(tools), options);
}

async function find(tools: Record<string, Tool>): Promise<FrameworkToolsFound> {
  const found: FrameworkTool[] = [];
  const skipped: SkippedTool[] = [];
  for (const [name, tool] of Object.entries(tools)) {
    const reason = reasonToSkip(tool);
    if (reason === undefined) found.push(await frameworkToolOf(name, tool));
    else skipped.push({ name, reason });
  }
  return { tools: found, skipped };
}

function reasonToSkip(tool: Tool): string | undefined {
  if (tool.type === "provider") return "it is a tool of the model's provider";
  if (tool.execute === undefined) return "it has no execute function";
  return undefined;
}

async function frameworkToolOf(name: string, tool: Tool): Promise<FrameworkTool> {
  const input = asSchema(tool.inputSchema);
  return {
    name,
    description: typeof tool.description === "string" ? tool.description : "",
    input: (await input.jsonSchema) as JSONSchema,
    ...(tool.outputSchema !== undefined && {
      output: (await asSchema(tool.outputSchema).jsonSchema) as JSONSchema,
    }),
    ...(tool.inputExamples && { examples: tool.inputExamples }),
    async invoke(received, ctx) {
      const validated = await validate(input, received);
      return lastOf(await tool.execute?.(validated, executionOptionsOf(ctx)));
    },
  };
}

async function validate(schema: ReturnType<typeof asSchema>, input: unknown): Promise<unknown> {
  if (schema.validate === undefined) return input;
  const result = await schema.validate(input);
  if (!result.success) throw new Error(`Invalid input: ${result.error.message}`);
  return result.value;
}

function executionOptionsOf(ctx: CallContext): ToolExecutionOptions<unknown> {
  return { toolCallId: ctx.callId, messages: [], abortSignal: ctx.signal, context: ctx.context };
}

/** A tool that streams its progress gives its result last. */
async function lastOf(output: unknown): Promise<unknown> {
  if (!isAsyncIterable(output)) return output;
  let last: unknown;
  for await (const part of output) last = part;
  return last;
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === "object" && value !== null && Symbol.asyncIterator in value;
}
