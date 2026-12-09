import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { jsonSchemaOf, type StandardSchema, validate } from "../descriptor/standard-schema.js";
import type { Journal } from "../journal/events.js";
import type { Json } from "../json.js";
import type { ToolRegistry } from "../registry/registry.js";
import { generateTypings } from "../typegen/typings.js";

/** The namespace of the functions a script shows artifacts with: `codemode.show.table(...)`. */
export const SHOW_NAMESPACE = "show";

/** One kind of thing a script can put in front of the user, such as a table or a chart. */
export interface ArtifactDefinition {
  /** What the model reads about it: what it is for and when to show one. */
  description: string;
  /** The shape of its value. The script is type-checked against it, and the value is validated. */
  schema: StandardSchema;
}

/** Something a script showed: the name of its kind and the value the script gave. */
export interface Artifact {
  name: string;
  value: Json;
}

/**
 * Each artifact as a tool `show.<name>`. A script shows an artifact by calling it, so the
 * policy decides about it and the journal records it like every other call.
 */
export function showTools(artifacts: Record<string, ArtifactDefinition>): ToolDescriptor[] {
  return Object.entries(artifacts).map(([name, artifact]) => ({
    name: `${SHOW_NAMESPACE}.${name}`,
    description: `${artifact.description}\nThe user sees it as it is. You get back only a note that it was shown.`,
    input: jsonSchemaOf(artifact.schema, "input"),
    output: { type: "string" },
    outputSource: "declared",
    effects: "read",
    effectsSource: "declared",
    async invoke(input) {
      await validate(artifact.schema, input);
      return `Shown to the user as "${name}".`;
    },
  }));
}

/** The host's registry plus the `show` tools. */
export function withShowTools(registry: ToolRegistry, tools: ToolDescriptor[]): ToolRegistry {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const allTools = () => {
    assertShowIsFree(registry.list());
    return [...registry.list(), ...tools];
  };
  return {
    add: (source) => registry.add(source),
    list: allTools,
    get: (name) => byName.get(name) ?? registry.get(name),
    search: (query, limit) => registry.search(query, limit),
    typings: (filter = () => true) => generateTypings(allTools().filter(filter)),
    close: () => registry.close(),
  };
}

/** What a run showed, in the order the script showed it. A call that failed or was denied showed nothing. */
export function artifactsIn(journal: Journal): Artifact[] {
  const shown = new Set(
    journal.events.flatMap((event) => (event.type === "tool.completed" ? [event.callId] : [])),
  );
  return journal.events.flatMap((event) =>
    event.type === "tool.requested" && isShowTool(event.tool) && shown.has(event.callId)
      ? [{ name: event.tool.slice(SHOW_NAMESPACE.length + 1), value: event.input }]
      : [],
  );
}

function isShowTool(name: string): boolean {
  return name.startsWith(`${SHOW_NAMESPACE}.`);
}

/** The host's tools may not take the namespace the artifacts are shown under. */
export function assertShowIsFree(tools: ToolDescriptor[]): void {
  const clash = tools.find((tool) => tool.name === SHOW_NAMESPACE || isShowTool(tool.name));
  if (clash !== undefined) {
    throw new Error(
      `The tool "${clash.name}" uses the name ${SHOW_NAMESPACE}, which "artifacts" needs. Rename the tool.`,
    );
  }
}
