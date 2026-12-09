import type { JSONSchema } from "../json.js";
import { API_NAME } from "../typegen/typings.js";

export interface ApiDescription {
  language: "typescript" | "javascript";
  typings: string;
}

const LANGUAGE_NAMES = { typescript: "TypeScript", javascript: "JavaScript" };

/** The default prompt for the code tool. Hosts replace it with `codeMode({ describe })`. */
export function describeCodeTool({ language, typings }: ApiDescription): string {
  return [
    `Run ${LANGUAGE_NAMES[language]} code that calls tools through the \`${API_NAME}\` object.`,
    "",
    "Write the body of an async function: `await` the tool calls and `return` the result.",
    "Only the returned value comes back to you. Filter, join and summarize inside the code and return only what you need. The value must be JSON.",
    `The code has no network, no file system and no imports. \`${API_NAME}\` is its only way out.`,
    "A tool call that fails or is denied throws an Error.",
    "",
    "The API:",
    "",
    "```ts",
    typings.trimEnd(),
    "```",
  ].join("\n");
}

export const CODE_TOOL_INPUT_SCHEMA: JSONSchema = {
  type: "object",
  properties: {
    code: { type: "string", description: "The body of an async function." },
  },
  required: ["code"],
  additionalProperties: false,
};
