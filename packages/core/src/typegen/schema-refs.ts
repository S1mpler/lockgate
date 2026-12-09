import type { JSONSchema } from "../json.js";

export interface LocalRef {
  /** The key of the definition, such as "PositionRow" for "#/$defs/PositionRow". */
  name: string;
  schema: JSONSchema;
}

/** The definition a `$ref` names inside its own document. Nothing for a ref that leaves the document. */
export function resolveLocalRef(ref: string, root: JSONSchema): LocalRef | undefined {
  const match = /^#\/(\$defs|definitions)\/(.+)$/.exec(ref);
  if (match === null || typeof root === "boolean") return undefined;
  const [, keyword, name] = match as unknown as [string, "$defs" | "definitions", string];
  const schema = root[keyword]?.[name];
  return schema === undefined ? undefined : { name, schema };
}
