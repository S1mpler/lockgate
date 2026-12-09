import type { ToolDescriptor, ToolSource } from "../descriptor/descriptor.js";
import { assertValidToolName, buildToolTree } from "../descriptor/tool-name.js";
import { generateTypings } from "../typegen/typings.js";

export interface ToolRegistry {
  add(source: ToolSource | ToolDescriptor): Promise<void>;
  list(): ToolDescriptor[];
  get(name: string): ToolDescriptor | undefined;
  /** Tools whose name or description mention the words of the query, best match first. */
  search(query: string, limit?: number): ToolDescriptor[];
  /** The `.d.ts` text the model reads. */
  typings(filter?: (tool: ToolDescriptor) => boolean): string;
  /**
   * Closes every source that was added, such as the connections to MCP servers.
   * Every source is closed even when one fails; the first failure is thrown afterwards.
   */
  close(): Promise<void>;
}

export async function createRegistry(
  sources: Array<ToolSource | ToolDescriptor> = [],
): Promise<ToolRegistry> {
  const tools = new Map<string, ToolDescriptor>();
  const openSources = new Set<ToolSource>();

  const registry: ToolRegistry = {
    async add(source) {
      if (isToolSource(source)) openSources.add(source);
      const loaded = isToolSource(source) ? await source.load() : [source];
      const combined = [...tools.values(), ...loaded];
      assertNamesFitTogether(combined);
      for (const tool of loaded) tools.set(tool.name, tool);
    },
    list: () => [...tools.values()],
    get: (name) => tools.get(name),
    search: (query, limit = 10) => rankByRelevance([...tools.values()], query).slice(0, limit),
    typings: (filter = () => true) => generateTypings([...tools.values()].filter(filter)),
    async close() {
      const closing = [...openSources];
      openSources.clear();
      const outcomes = await Promise.allSettled(closing.map((source) => source.close?.()));
      const failed = outcomes.find((outcome) => outcome.status === "rejected");
      if (failed !== undefined) throw failed.reason;
    },
  };

  for (const source of sources) await registry.add(source);
  return registry;
}

function isToolSource(source: ToolSource | ToolDescriptor): source is ToolSource {
  return "load" in source;
}

function assertNamesFitTogether(tools: ToolDescriptor[]): void {
  for (const tool of tools) assertValidToolName(tool.name);
  buildToolTree(tools.map((tool) => [tool.name, tool]));
}

function rankByRelevance(tools: ToolDescriptor[], query: string): ToolDescriptor[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return tools
    .map((tool) => ({ tool, score: relevance(tool, words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ tool }) => tool);
}

function relevance(tool: ToolDescriptor, words: string[]): number {
  const NAME_WEIGHT = 3;
  const name = tool.name.toLowerCase();
  const description = tool.description.toLowerCase();
  return words.reduce(
    (score, word) =>
      score + (name.includes(word) ? NAME_WEIGHT : 0) + (description.includes(word) ? 1 : 0),
    0,
  );
}
