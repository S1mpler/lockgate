import {
  type Approve,
  type ApprovePlan,
  type CodeTool,
  type DirectTool,
  type FinishedRun,
  type GateTool,
  type Json,
  type RunError,
  runToEnd,
} from "@forceps/lockgate-core";
import { type JSONSchema7, jsonSchema, type ModelMessage, type Tool, tool } from "ai";
import type { CompletedRun, OutputShape } from "./output-shape.js";

/**
 * What the AI SDK gives a tool's `execute` besides the input.
 * AI SDK 7 carries the context of a call in `context`, AI SDK 6 in `experimental_context`.
 */
export interface AiSdkCall {
  toolCallId: string;
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
  context?: unknown;
  experimental_context?: unknown;
}

export interface AiSdkToolOptions<HostContext = unknown, Output = Json> {
  /**
   * Answers a tool call that the policy sent to a human. The run waits for the answer.
   * Without it, every such call is denied.
   */
  approve?: Approve;
  /**
   * Answers the whole plan of a script at once, before it runs: the script is dry-run, and
   * `allow` makes all of its planned changes without asking about each. Calls outside the plan
   * still go to `approve`. Reads run twice. See `code.plan`.
   */
  approvePlan?: ApprovePlan;
  /** The host context for a run: the user, the tenant. It reaches your tools and never the sandbox. */
  context?: (call: AiSdkCall) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
  /**
   * What each tool returns to your code and your UI, and what the model reads of that.
   * Without it a tool returns the run's value. `runDetails` returns the value together with
   * the tools the script called and what it showed, and the model still reads only the value.
   */
  output?: OutputShape<Output>;
  /**
   * The `strict` setting of the code tool: a provider that supports it then generates
   * only inputs that fit the tool's schema, which is one `code` string.
   */
  strict?: boolean;
}

/**
 * The code tool under its name `code`, and every tool the model may call directly
 * under the name the model calls it by.
 */
export interface AiSdkTools<Output = Json> {
  code: Tool<{ code: string }, Output>;
  [directTool: string]: Tool<{ code: string }, Output> | Tool<Record<string, unknown>, Output>;
}

/**
 * The lockgate code tool as a Vercel AI SDK tool, under its name `code`, together with every tool
 * the model may call directly (the tools with `direct`), keyed by the names the model calls them by.
 * Give it as `tools`, or spread it into them.
 * A completed run returns the script's value. A failed run throws,
 * so the model receives the error with its line and can fix the script.
 */
export function aiSdkTools<HostContext = unknown, Output = Json>(
  code: CodeTool<HostContext>,
  options: AiSdkToolOptions<HostContext, Output> = {},
): AiSdkTools<Output> {
  const direct = code.direct.map((gateTool) => [
    gateTool.name,
    toolFor<Record<string, unknown>, HostContext, Output>(gateTool, options, {
      forModel: (value, input) => gateTool.forModel(value, input),
    }),
  ]);
  return {
    code: toolFor<{ code: string }, HostContext, Output>(code, options, {
      ...(options.strict !== undefined && { strict: options.strict }),
    }),
    ...Object.fromEntries(direct),
  };
}

interface ToolSettings {
  strict?: boolean;
  /** What the model reads of the run's value, for a tool with a view of its own for the model. */
  forModel?: DirectTool["forModel"];
}

function toolFor<Input, HostContext, Output>(
  gateTool: GateTool<HostContext>,
  options: AiSdkToolOptions<HostContext, Output>,
  settings: ToolSettings,
): Tool<Input, Output> {
  const { output: shape } = options;
  // The AI SDK's own type for this object differs between its versions 6 and 7.
  const definition = {
    description: gateTool.description,
    inputSchema: jsonSchema<Input>(gateTool.inputSchema as JSONSchema7),
    ...(settings.strict !== undefined && { strict: settings.strict }),
    async execute(input: Input, call: AiSdkCall) {
      const run = await runToEnd(gateTool, input, options, {
        ...(call.abortSignal && { signal: call.abortSignal }),
        ...(options.context && { context: options.context(call) }),
      });
      options.onRun?.(run);
      if (run.status === "failed") throw new Error(explain(run.error));
      return shape ? shape.of(run) : valueAsOutput<Output>(run);
    },
    async toModelOutput({ input, output }: { input: unknown; output: unknown }) {
      if (shape) return modelOutput(shape.forModel(output as Output));
      const value = output as Json;
      return modelOutput(settings.forModel ? await settings.forModel(value, input) : value);
    },
  };
  return tool(definition as unknown as Tool<Input, Output>);
}

/** Without a shape, `Output` is `Json`: the tool returns the run's value. */
function valueAsOutput<Output>(run: CompletedRun): Output {
  return run.value as Output;
}

/** A string reaches the model as text and everything else as JSON, as the AI SDK does on its own. */
function modelOutput(value: Json) {
  return typeof value === "string"
    ? { type: "text" as const, value }
    : { type: "json" as const, value };
}

function explain(error: RunError): string {
  return error.codeExcerpt ? `${error.message}\n\n${error.codeExcerpt}` : error.message;
}
