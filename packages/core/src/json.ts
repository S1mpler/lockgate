export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface JSONSchemaObject {
  type?: string | string[];
  description?: string;
  properties?: Record<string, JSONSchema>;
  required?: string[];
  additionalProperties?: JSONSchema;
  items?: JSONSchema;
  prefixItems?: JSONSchema[];
  enum?: Json[];
  const?: Json;
  anyOf?: JSONSchema[];
  oneOf?: JSONSchema[];
  allOf?: JSONSchema[];
  $ref?: string;
  $defs?: Record<string, JSONSchema>;
  definitions?: Record<string, JSONSchema>;
  [keyword: string]: unknown;
}

export type JSONSchema = boolean | JSONSchemaObject;

/** Values that JSON cannot hold (undefined, functions, class instances) are dropped or flattened. */
export function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value) ?? "null");
}

export function byteLength(value: Json): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}
