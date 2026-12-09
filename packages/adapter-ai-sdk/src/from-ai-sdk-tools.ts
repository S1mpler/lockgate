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
import { asSchema, type Tool } from "ai";
import { type ToolsOfRun, toolsOfRun } from "./tools-of-run.js";

export type FromAiSdkToolsOptions = FrameworkToolsOptions;

/**
 * The tools your AI SDK application already has, as lockgate tools: put the result into
 * `createRegistry`. Each tool keeps its description, schemas, `execute` and `toModelOutput`.
 *
 * Give the tools, or a function that builds them from the host context when your tools
 * close over the request: `fromAiSdkTools((session) => toolsFor(session), options)`.
 * The function runs once when the tools load, to read their names and schemas, with a
 * context that cannot be read: there is no run yet. After that it runs for each run,
 * with the context of that run, and the tool it builds then is the one that executes.
 *
 * A tool counts as a write until `reads` or `destructive` names it, by its key in `tools`.
 * A tool without `execute` and a tool of the model's provider are left out, with a warning.
 * `execute` receives the call's id, the run's abort signal and the host context as `context`
 * (`experimental_context` in AI SDK 6); `messages` is empty, because a script calls the tool,
 * not a model turn. A tool's own `needsApproval` is not read: lockgate's policy decides
 * about every call.
 *
 * Give the model the code tool in place of these tools, not next to them.
 * A tool the model calls on its own passes no policy.
 */
export function fromAiSdkTools<HostContext = unknown>(
  tools: Record<string, Tool> | ((context: HostContext) => Record<string, Tool>),
  options: FromAiSdkToolsOptions,
): ToolSource {
  const ofRun = toolsOfRun(tools);
  return frameworkTools("AI SDK", () => find(ofRun), options);
}

async function find(ofRun: ToolsOfRun): Promise<FrameworkToolsFound> {
  const found: FrameworkTool[] = [];
  const skipped: SkippedTool[] = [];
  for (const [name, tool] of Object.entries(ofRun.whenLoading())) {
    const reason = reasonToSkip(tool);
    if (reason === undefined) found.push(await frameworkToolOf(name, tool, ofRun));
    else skipped.push({ name, reason });
  }
  return { tools: found, skipped };
}

function reasonToSkip(tool: Tool): string | undefined {
  if (tool.type === "provider") return "it is a tool of the model's provider";
  if (tool.execute === undefined) return "it has no execute function";
  return undefined;
}

async function frameworkToolOf(
  name: string,
  tool: Tool,
  ofRun: ToolsOfRun,
): Promise<FrameworkTool> {
  const input = asSchema(tool.inputSchema);
  const { toModelOutput } = tool;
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
      const execute = ofRun.during(ctx.context, name).execute as Execute | undefined;
      return lastOf(await execute?.(validated, executionOptionsOf(ctx)));
    },
    ...(toModelOutput && {
      async forModel(output: unknown, received: unknown) {
        const forModel = await toModelOutput({ toolCallId: name, input: received, output });
        return forModel.type === "text" || forModel.type === "json" ? forModel.value : output;
      },
    }),
  };
}

type Execute = (input: unknown, options: ReturnType<typeof executionOptionsOf>) => unknown;

async function validate(schema: ReturnType<typeof asSchema>, input: unknown): Promise<unknown> {
  if (schema.validate === undefined) return input;
  const result = await schema.validate(input);
  if (!result.success) throw new Error(`Invalid input: ${result.error.message}`);
  return result.value;
}

/** AI SDK 7 reads the context of a call from `context`, AI SDK 6 from `experimental_context`. */
function executionOptionsOf(ctx: CallContext) {
  return {
    toolCallId: ctx.callId,
    messages: [],
    abortSignal: ctx.signal,
    context: ctx.context,
    experimental_context: ctx.context,
  };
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
