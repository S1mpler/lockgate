const WORD_BREAK = /[^A-Za-z0-9_$]+/;
const PATH_SEPARATOR = /[./]/;

/**
 * The dotted name a script calls a tool by, from the name it has elsewhere.
 * "create-issue" in the namespace "github" becomes "github.createIssue".
 * Dots and slashes in the tool's name become nested namespaces.
 */
export function scriptNameFor(namespace: string, toolName: string): string {
  const segments = [...namespace.split("."), ...toolName.split(PATH_SEPARATOR)];
  return segments.map((segment) => identifierFrom(segment, toolName)).join(".");
}

function identifierFrom(text: string, origin: string): string {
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
