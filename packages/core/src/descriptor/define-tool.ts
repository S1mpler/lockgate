import type { CallContext, Effects, ToolDescriptor, ToolExample } from "./descriptor.js";
import {
  describeIssues,
  type InferInput,
  type InferOutput,
  jsonSchemaOf,
  type StandardSchema,
} from "./standard-schema.js";
import { assertValidToolName } from "./tool-name.js";

export interface ToolDefinition<
  Input extends StandardSchema,
  Output extends StandardSchema,
  HostContext,
> {
  name: string;
  description: string;
  effects: Effects;
  input: Input;
  output?: Output;
  examples?: Array<ToolExample & { input: InferInput<Input> }>;
  /** What the tool's output is, for data-flow rules, such as `"untrusted"` or `"pii"`. */
  labels?: readonly string[];
  invoke(
    input: InferOutput<Input>,
    ctx: CallContext<HostContext>,
  ): InferInput<Output> | Promise<InferInput<Output>>;
  /**
   * What `invoke` would return, without making the change. A dry run (`code.plan`) calls it
   * for a tool that writes, so the script can go on. Without it, the script gets `null`.
   */
  simulate?(
    input: InferOutput<Input>,
    ctx: CallContext<HostContext>,
  ): InferInput<Output> | Promise<InferInput<Output>>;
}

/**
 * A tool made by `defineTool`. It goes into a registry like any `ToolDescriptor`,
 * and keeps the types of its schemas, so a test can call `invoke` with type checking.
 * The input is still validated against the schema when it runs.
 */
export interface DefinedTool<
  Input extends StandardSchema,
  Output extends StandardSchema = StandardSchema<unknown>,
  HostContext = unknown,
> extends ToolDescriptor {
  invoke(input: InferInput<Input>, ctx: CallContext<HostContext>): Promise<InferInput<Output>>;
}

/** Defines a tool in code. The schema can come from any Standard Schema library. */
export function defineTool<
  Input extends StandardSchema,
  Output extends StandardSchema = StandardSchema<unknown>,
  HostContext = unknown,
>(definition: ToolDefinition<Input, Output, HostContext>): DefinedTool<Input, Output, HostContext> {
  assertValidToolName(definition.name);

  return {
    name: definition.name,
    description: definition.description,
    effects: definition.effects,
    effectsSource: "declared",
    input: jsonSchemaOf(definition.input, "input"),
    ...(definition.output && {
      output: jsonSchemaOf(definition.output, "output"),
      outputSource: "declared" as const,
    }),
    ...(definition.examples && { examples: definition.examples }),
    ...(definition.labels && { labels: definition.labels }),
    async invoke(input: unknown, ctx: CallContext<HostContext>) {
      const validated = await validate(definition.input, input);
      return definition.invoke(validated, ctx);
    },
    ...(definition.simulate && {
      async simulate(input: unknown, ctx: CallContext<HostContext>) {
        const validated = await validate(definition.input, input);
        return definition.simulate?.(validated, ctx);
      },
    }),
  };
}

async function validate<Schema extends StandardSchema>(
  schema: Schema,
  input: unknown,
): Promise<InferOutput<Schema>> {
  const result = await schema["~standard"].validate(input);
  if (result.issues !== undefined) {
    throw new Error(`Invalid input: ${describeIssues(result.issues)}`);
  }
  return result.value;
}
