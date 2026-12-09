import type { Compiler } from "../compiler/compiler.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import type { ToolRegistry } from "../registry/registry.js";
import { generateTypings } from "../typegen/typings.js";
import type { ApiDescription } from "./describe.js";
import { modelNameOf } from "./direct-tools.js";
import { namespacesOf, searchModeTypings } from "./search-tools.js";

export interface ApiSurface {
  /** The host's own registry, without `searchTools`. */
  hostRegistry: ToolRegistry;
  language: Compiler["language"];
  isSearch: boolean;
  /** The tools the model can also call directly. */
  direct: ToolDescriptor[];
}

/** What the code tool's prompt says about the API. It does not repeat what a direct tool's definition says. */
export function describeApi({
  hostRegistry,
  language,
  isSearch,
  direct,
}: ApiSurface): ApiDescription {
  const directNames = new Set(direct.map((tool) => tool.name));
  const definedElsewhere = (tool: ToolDescriptor) =>
    directNames.has(tool.name) ? modelNameOf(tool.name) : undefined;
  const hostTools = hostRegistry.list();
  const directTools = direct.map((tool) => modelNameOf(tool.name));

  if (!isSearch) {
    return {
      kind: "full",
      language,
      typings: generateTypings(hostTools, definedElsewhere),
      directTools,
    };
  }
  return {
    kind: "search",
    language,
    typings: searchModeTypings(hostRegistry, direct, definedElsewhere),
    toolCount: hostTools.length,
    namespaces: namespacesOf(hostTools),
    directTools,
  };
}
