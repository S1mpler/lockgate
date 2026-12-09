import type { JSONSchema } from "../json.js";

/**
 * The parts of Standard Schema (https://standardschema.dev) that lockgate reads.
 * Zod, Valibot and ArkType schemas match this shape.
 */
export interface StandardSchema<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => ValidationResult<Output> | Promise<ValidationResult<Output>>;
    readonly jsonSchema?: {
      readonly input: (options: JsonSchemaOptions) => Record<string, unknown>;
      readonly output: (options: JsonSchemaOptions) => Record<string, unknown>;
    };
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

export type ValidationResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<ValidationIssue> };

export interface ValidationIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

interface JsonSchemaOptions {
  readonly target: "draft-2020-12";
}

export type InferInput<Schema extends StandardSchema> = NonNullable<
  Schema["~standard"]["types"]
>["input"];

export type InferOutput<Schema extends StandardSchema> = NonNullable<
  Schema["~standard"]["types"]
>["output"];

export function jsonSchemaOf(schema: StandardSchema, direction: "input" | "output"): JSONSchema {
  const converter = schema["~standard"].jsonSchema;
  if (converter === undefined) {
    throw new Error(
      `The "${schema["~standard"].vendor}" schema cannot produce JSON Schema. Use a library version that implements Standard JSON Schema.`,
    );
  }
  const { $schema: _dialect, ...jsonSchema } = converter[direction]({ target: "draft-2020-12" });
  return jsonSchema;
}

export function describeIssues(issues: ReadonlyArray<ValidationIssue>): string {
  return issues.map(describeIssue).join("; ");
}

function describeIssue(issue: ValidationIssue): string {
  const path = (issue.path ?? [])
    .map((segment) => String(typeof segment === "object" ? segment.key : segment))
    .join(".");
  return path === "" ? issue.message : `${path}: ${issue.message}`;
}
