const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Tools grouped by the dotted segments of their names. A value is a leaf or a nested namespace. */
export type ToolTree<Leaf> = Map<string, Leaf | ToolTree<Leaf>>;

export function isNamespace<Leaf>(node: Leaf | ToolTree<Leaf>): node is ToolTree<Leaf> {
  return node instanceof Map;
}

export function assertValidToolName(name: string): void {
  const segments = name.split(".");
  const invalid = segments.find((segment) => !IDENTIFIER.test(segment));
  if (invalid !== undefined) {
    throw new Error(
      `Invalid tool name "${name}": every dot-separated part must be a JavaScript identifier.`,
    );
  }
}

export function buildToolTree<Leaf>(tools: Array<[name: string, leaf: Leaf]>): ToolTree<Leaf> {
  const root: ToolTree<Leaf> = new Map();
  for (const [name, leaf] of tools) {
    const segments = name.split(".");
    const leafName = segments.pop() as string;
    const namespace = descend(root, segments, name);
    if (namespace.has(leafName)) {
      throw new Error(`Tool name "${name}" collides with another tool or namespace.`);
    }
    namespace.set(leafName, leaf);
  }
  return root;
}

function descend<Leaf>(root: ToolTree<Leaf>, segments: string[], toolName: string): ToolTree<Leaf> {
  let namespace = root;
  for (const segment of segments) {
    const existing = namespace.get(segment);
    if (existing === undefined) {
      const created: ToolTree<Leaf> = new Map();
      namespace.set(segment, created);
      namespace = created;
    } else if (isNamespace(existing)) {
      namespace = existing;
    } else {
      throw new Error(`Tool name "${toolName}" collides with the tool "${segment}".`);
    }
  }
  return namespace;
}
