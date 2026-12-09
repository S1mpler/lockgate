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
  invoke(
    input: InferOutput<Input>,
    ctx: CallContext<HostContext>,
  ): InferInput<Output> | Promise<InferInput<Output>>;
}

/** Defines a tool in code. The schema can come from any Standard Schema library. */
export function defineTool<
  Input extends StandardSchema,
  Output extends StandardSchema = StandardSchema<unknown>,
  HostContext = unknown,
>(definition: ToolDefinition<Input, Output, HostContext>): ToolDescriptor {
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
    async invoke(input, ctx) {
      const validated = await validate(definition.input, input);
      return definition.invoke(validated, ctx as CallContext<HostContext>);
    },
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
