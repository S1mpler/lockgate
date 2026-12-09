import type { Tool } from "ai";

type Tools = Record<string, Tool>;

/** The host's AI SDK tools at the two times lockgate needs them. */
export interface ToolsOfRun {
  /** The tools as they are when no run exists, to read their names and schemas. */
  whenLoading(): Tools;
  /** The tool that executes a call of a run with this host context. */
  during(context: unknown, name: string): Tool;
}

export function toolsOfRun<HostContext>(
  tools: Tools | ((context: HostContext) => Tools),
): ToolsOfRun {
  if (typeof tools !== "function") {
    return { whenLoading: () => tools, during: (_context, name) => toolNamed(name, tools) };
  }

  const builtFor = new WeakMap<object, Tools>();
  const build = (context: unknown): Tools => {
    if (typeof context !== "object" || context === null) return tools(context as HostContext);
    const known = builtFor.get(context) ?? tools(context as HostContext);
    builtFor.set(context, known);
    return known;
  };
  return {
    whenLoading: () => tools(CONTEXT_BEFORE_ANY_RUN as HostContext),
    during: (context, name) => toolNamed(name, build(context)),
  };
}

function toolNamed(name: string, tools: Tools): Tool {
  const tool = tools[name];
  if (tool === undefined) {
    throw new Error(
      `The tools built for this run have no "${name}". The function given to fromAiSdkTools must return the same tools for every context.`,
    );
  }
  return tool;
}

/**
 * Stands in for the host context while the tools load. A function that only passes the
 * context on to its tools never notices. One that reads it gets told why it cannot.
 */
const CONTEXT_BEFORE_ANY_RUN: object = new Proxy(
  {},
  {
    get(_target, property) {
      if (typeof property === "symbol") return undefined;
      throw new Error(
        `The function given to fromAiSdkTools read "${property}" of the host context while the tools loaded. No run exists then, so there is no context. Read the context inside each tool's execute.`,
      );
    },
  },
);
