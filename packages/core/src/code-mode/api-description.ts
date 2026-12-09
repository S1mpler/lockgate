import type { Compiler } from "../compiler/compiler.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import type { ToolRegistry } from "../registry/registry.js";
import { generateTypings } from "../typegen/typings.js";
import { assertShowIsFree, SHOW_NAMESPACE } from "./artifacts.js";
import type { ApiDescription } from "./describe.js";
import { modelNameOf } from "./direct-tools.js";
import { namespacesOf, searchModeTypings } from "./search-tools.js";

export interface ApiSurface {
  /** The host's own registry, without `searchTools` and the `show` tools. */
  hostRegistry: ToolRegistry;
  language: Compiler["language"];
  isSearch: boolean;
  /** The tools the model can also call directly. */
  direct: ToolDescriptor[];
  /** The tools a script shows artifacts with. */
  showTools: ToolDescriptor[];
}

/** What the code tool's prompt says about the API. It does not repeat an input the model already has a definition of. */
export function describeApi(surface: ApiSurface): ApiDescription {
  const { hostRegistry, language, direct, showTools } = surface;
  const directNames = new Set(direct.map((tool) => tool.name));
  const definedElsewhere = (tool: ToolDescriptor) =>
    directNames.has(tool.name) ? modelNameOf(tool.name) : tool.alsoKnownAs;
  const typingsOptions = { definedElsewhere };
  const hostTools = hostRegistry.list();
  if (showTools.length > 0) assertShowIsFree(hostTools);
  const common = {
    language,
    directTools: direct.map((tool) => modelNameOf(tool.name)),
    artifacts: showTools.map((tool) => tool.name.slice(SHOW_NAMESPACE.length + 1)),
  };

  if (!surface.isSearch) {
    return {
      kind: "full",
      ...common,
      typings: generateTypings([...hostTools, ...showTools], typingsOptions),
    };
  }
  return {
    kind: "search",
    ...common,
    typings: searchModeTypings(hostRegistry, [...direct, ...showTools], typingsOptions),
    toolCount: hostTools.length,
    namespaces: namespacesOf(hostTools),
  };
}
