import type { Endpoint } from "./endpoints.js";

const WORD_BREAK = /[^A-Za-z0-9_$]+/;

/**
 * The name a script calls an operation by: its `operationId` in camelCase, such as
 * "list-pets" → "listPets", or the method and path when it has none:
 * GET /pets/{petId} → "getPetsByPetId".
 */
export function toolNameFor(namespace: string, endpoint: Endpoint): string {
  return `${namespace}.${identifierFrom(endpoint.operationId ?? routeWords(endpoint), endpoint.key)}`;
}

/** A JavaScript identifier in camelCase. Throws a message that names the origin when none can be made. */
export function identifierFrom(text: string, origin = text): string {
  const [first = "", ...rest] = text.split(WORD_BREAK).filter(Boolean);
  const camelCased = lowerFirst(first) + rest.map(upperFirst).join("");
  if (camelCased === "") throw new Error(`Cannot make a JavaScript name from "${origin}".`);
  return /^[0-9]/.test(camelCased) ? `_${camelCased}` : camelCased;
}

function routeWords(endpoint: Endpoint): string {
  const segments = endpoint.path
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/^\{(.+)\}$/, "by $1"));
  return [endpoint.method, ...segments].join(" ");
}

function lowerFirst(word: string): string {
  return word.charAt(0).toLowerCase() + word.slice(1);
}

function upperFirst(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
