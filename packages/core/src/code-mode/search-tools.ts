import type { ToolDescriptor } from "../descriptor/descriptor.js";
import type { ToolRegistry } from "../registry/registry.js";
import { generateTypings, type TypingsOptions } from "../typegen/typings.js";

/** The function a script calls to read the types of tools the prompt does not show. */
export const SEARCH_TOOL_NAME = "searchTools";

const DEFAULT_MATCHES = 10;
const MAX_MATCHES = 25;

/** A namespace of the API and how many tools it holds. */
export interface Namespace {
  name: string;
  toolCount: number;
}

/**
 * The host's registry plus `searchTools`. The type check sees every tool,
 * so a script that calls a tool it did not look up still gets precise errors.
 */
export function withSearchTool(
  registry: ToolRegistry,
  inputs: TypingsOptions["inputs"] = {},
): ToolRegistry {
  const searchTool = searchToolFor(registry, inputs);
  const hostTools = () => {
    const tools = registry.list();
    assertNoClash(tools);
    return tools;
  };
  const allTools = () => [...hostTools(), searchTool];

  return {
    add: (source) => registry.add(source),
    list: allTools,
    get: (name) => (name === SEARCH_TOOL_NAME ? searchTool : registry.get(name)),
    search: (query, limit) => registry.search(query, limit),
    typings: (filter = () => true) => generateTypings(allTools().filter(filter)),
    close: () => registry.close(),
  };
}

/**
 * What the prompt shows of the API in search mode: `searchTools` and the tools
 * the prompt always shows, such as those the model can also call directly.
 */
export function searchModeTypings(
  registry: ToolRegistry,
  alwaysShown: ToolDescriptor[],
  options: TypingsOptions,
): string {
  assertNoClash(registry.list());
  return generateTypings([searchToolFor(registry, options.inputs), ...alwaysShown], options);
}

/** Top-level namespaces with their tool counts, largest first. */
export function namespacesOf(tools: ToolDescriptor[]): Namespace[] {
  const counts = new Map<string, number>();
  for (const tool of tools) {
    const [first = tool.name, ...rest] = tool.name.split(".");
    const namespace = rest.length === 0 ? "(top level)" : first;
    counts.set(namespace, (counts.get(namespace) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, toolCount]) => ({ name, toolCount }))
    .sort((a, b) => b.toolCount - a.toolCount || a.name.localeCompare(b.name));
}

function searchToolFor(registry: ToolRegistry, inputs: TypingsOptions["inputs"]): ToolDescriptor {
  return {
    name: SEARCH_TOOL_NAME,
    description: `Returns the TypeScript declarations of the tools that best match the words of the query, at most ${MAX_MATCHES}.`,
    effects: "read",
    effectsSource: "declared",
    input: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words from the tool names or descriptions." },
        limit: { type: "integer", description: `How many tools, ${DEFAULT_MATCHES} by default.` },
      },
      required: ["query"],
      additionalProperties: false,
    },
    output: { type: "string" },
    outputSource: "declared",
    async invoke(input) {
      const { query, limit } = searchInput(input);
      const matches = registry.search(query, Math.min(limit ?? DEFAULT_MATCHES, MAX_MATCHES));
      if (matches.length > 0) return generateTypings(matches, { ...(inputs && { inputs }) });
      const namespaces = namespacesOf(registry.list()).map((namespace) => namespace.name);
      return `No tool matches "${query}". Try other words, or a namespace: ${namespaces.join(", ")}.`;
    },
  };
}

function searchInput(input: unknown): { query: string; limit?: number } {
  const { query, limit } = (input ?? {}) as Record<string, unknown>;
  if (typeof query !== "string") throw new Error("searchTools needs a query string.");
  if (limit !== undefined && (typeof limit !== "number" || limit < 1)) {
    throw new Error("The limit of searchTools must be a positive number.");
  }
  return { query, ...(limit !== undefined && { limit: Math.floor(limit) }) };
}

function assertNoClash(tools: ToolDescriptor[]): void {
  const clash = tools.find(
    (tool) => tool.name === SEARCH_TOOL_NAME || tool.name.startsWith(`${SEARCH_TOOL_NAME}.`),
  );
  if (clash !== undefined) {
    throw new Error(
      `The tool "${clash.name}" uses the name ${SEARCH_TOOL_NAME}, which search mode needs. Rename the tool.`,
    );
  }
}
