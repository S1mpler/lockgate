import type { JSONSchema } from "../json.js";
import { API_NAME } from "../typegen/typings.js";
import { SHOW_NAMESPACE } from "./artifacts.js";
import { type Namespace, SEARCH_TOOL_NAME } from "./search-tools.js";

/** What the prompt says about the API: every tool's types, or how to search for them. */
export type ApiDescription =
  | {
      kind: "full";
      language: "typescript" | "javascript";
      /** The `.d.ts` of every tool. */
      typings: string;
      /** The names of the tools the model can also call directly, as the model knows them. */
      directTools: string[];
      /** The names of the artifacts a script can show the user. Empty unless `codeMode` got `artifacts`. */
      artifacts: string[];
    }
  | {
      kind: "search";
      language: "typescript" | "javascript";
      /** The `.d.ts` of `searchTools`, and of the tools the model can also call directly. */
      typings: string;
      toolCount: number;
      namespaces: Namespace[];
      /** The names of the tools the model can also call directly, as the model knows them. */
      directTools: string[];
      /** The names of the artifacts a script can show the user. Empty unless `codeMode` got `artifacts`. */
      artifacts: string[];
    };

const LANGUAGE_NAMES = { typescript: "TypeScript", javascript: "JavaScript" };

/** The default prompt for the code tool. Hosts replace it with `codeMode({ describe })`. */
export function describeCodeTool(api: ApiDescription): string {
  const { language, typings } = api;
  return [
    `Run ${LANGUAGE_NAMES[language]} code that calls tools through the \`${API_NAME}\` object.`,
    "",
    "Write the body of an async function: `await` the tool calls and `return` the result.",
    "Only the returned value comes back to you. Filter, join and summarize inside the code and return only what you need. The value must be JSON.",
    `The code has no network, no file system and no imports. \`${API_NAME}\` is its only way out.`,
    "A tool call that fails or is denied throws an Error.",
    "",
    ...(api.directTools.length > 0 ? DIRECT_INSTRUCTIONS : []),
    ...(api.artifacts.length > 0 ? SHOW_INSTRUCTIONS : []),
    ...(api.kind === "search" ? searchInstructions(api) : []),
    "The API:",
    "",
    "```ts",
    typings.trimEnd(),
    "```",
  ].join("\n");
}

const DIRECT_INSTRUCTIONS = [
  "Some tools you can also call directly. Do that for one call whose whole result you want.",
  "Write code when a task takes several calls, or when you need only part of a large result.",
  "",
];

const SHOW_INSTRUCTIONS = [
  `\`${API_NAME}.${SHOW_NAMESPACE}\` puts a result in front of the user as it is, without passing through you.`,
  "Show what the user asked to see, and return only a short note of what you showed, not the data again.",
  "",
];

function searchInstructions(api: ApiDescription & { kind: "search" }): string[] {
  const namespaces = api.namespaces.map(({ name, toolCount }) => `${name} (${toolCount})`);
  return [
    api.directTools.length > 0
      ? `The API has ${api.toolCount} tools. Only those you can call directly are shown here. Look the others up first:`
      : `The API has ${api.toolCount} tools. Their types are not shown here, so look them up first:`,
    `\`${API_NAME}.${SEARCH_TOOL_NAME}({ query })\` returns the declarations of the tools that match the words of the query.`,
    "Run a script that returns what it finds, read the declarations, then write the script that calls the tools.",
    `Namespaces, with their number of tools: ${namespaces.join(", ")}.`,
    "",
  ];
}

export const CODE_TOOL_INPUT_SCHEMA: JSONSchema = {
  type: "object",
  properties: {
    code: { type: "string", description: "The body of an async function." },
  },
  required: ["code"],
  additionalProperties: false,
};
