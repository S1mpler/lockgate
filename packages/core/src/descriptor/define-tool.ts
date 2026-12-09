import {
  type CallContext,
  type Effects,
  modelFactsOf,
  type ToolDescriptor,
  type ToolExample,
} from "./descriptor.js";
import {
  type InferInput,
  type InferOutput,
  jsonSchemaOf,
  type StandardSchema,
  validate,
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
  /**
   * What the model reads of the output when it calls the tool directly, such as a summary.
   * The host still receives the whole output. It must return the same for the same output
   * and input, because an adapter may call it again in a later request.
   */
  forModel?(output: InferInput<Output>, input: InferInput<Input>): unknown;
  /** Lets the model also call the tool directly, next to the code tool. */
  direct?: boolean;
  /** The name of a tool the model already has outside lockgate, with the same input. */
  alsoKnownAs?: string;
  /** Lets a script leave out a required property that may be `null`. The tool gets `null` for it. */
  nullMeansUnused?: boolean;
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
    ...modelFactsOf(definition),
    async invoke(input: unknown, ctx: CallContext<HostContext>) {
      const validated = await validate(definition.input, input);
      return definition.invoke(validated, ctx);
    },
    ...(definition.forModel && {
      forModel: (output: unknown, input: unknown) =>
        definition.forModel?.(output as InferInput<Output>, input as InferInput<Input>),
    }),
    ...(definition.simulate && {
      async simulate(input: unknown, ctx: CallContext<HostContext>) {
        const validated = await validate(definition.input, input);
        return definition.simulate?.(validated, ctx);
      },
    }),
  };
}
