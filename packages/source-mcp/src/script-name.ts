const WORD_BREAK = /[^A-Za-z0-9_$]+/;
const PATH_SEPARATOR = /[./]/;

/**
 * The dotted name a script calls an MCP tool by.
 * "create-issue" on a server named "github" becomes "github.createIssue".
 * Dots and slashes in the tool's name become nested namespaces.
 */
export function scriptNameFor(namespace: string, mcpToolName: string): string {
  const segments = [namespace, ...mcpToolName.split(PATH_SEPARATOR)];
  return segments.map((segment) => identifierFrom(segment, mcpToolName)).join(".");
}

export function identifierFrom(text: string, origin = text): string {
  const [first = "", ...rest] = text.split(WORD_BREAK).filter(Boolean);
  const camelCased = first + rest.map(capitalize).join("");
  if (camelCased === "") {
    throw new Error(`Cannot make a JavaScript name from "${origin}".`);
  }
  return /^[0-9]/.test(camelCased) ? `_${camelCased}` : camelCased;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
