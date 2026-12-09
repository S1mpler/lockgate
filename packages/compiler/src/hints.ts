import type { Diagnostic } from "@forceps/lockgate-core";

const LITERAL_EXPECTED = /Type 'string' is not assignable to type '"/;
const IMPLICIT_ANY = /implicitly has an 'any' type/;

const LITERAL_HINT =
  'Hint: the value comes from a variable that TypeScript reads as any string. Write the value where it is used, or add "as const" to the array or object it comes from.';
const IMPLICIT_ANY_HINT = "Hint: give the parameter a type, for example (place: string) => ... .";

/** Adds what to change to the two type errors a model most often makes in a short script. */
export function withHint(diagnostic: Diagnostic): Diagnostic {
  const hint = hintFor(diagnostic.message);
  return hint === undefined
    ? diagnostic
    : { ...diagnostic, message: `${diagnostic.message}\n${hint}` };
}

function hintFor(message: string): string | undefined {
  if (LITERAL_EXPECTED.test(message)) return LITERAL_HINT;
  if (IMPLICIT_ANY.test(message)) return IMPLICIT_ANY_HINT;
  return undefined;
}
