/**
 * A script is the body of an async function. To parse it, the compiler puts it inside one.
 * The opening sits on the script's first line, so every line keeps its number.
 */
const FUNCTION_OPENING = "async function __lockgate_script__() {";
const FUNCTION_CLOSING = "\n}";

export const SCRIPT_FILE = "/script.ts";

export function asFunction(script: string): string {
  return `${FUNCTION_OPENING}${script}${FUNCTION_CLOSING}`;
}

export function bodyOf(functionText: string): string {
  return functionText.slice(FUNCTION_OPENING.length, -FUNCTION_CLOSING.length);
}
