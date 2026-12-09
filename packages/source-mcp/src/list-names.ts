const LISTED_NAMES = 10;

/** Names for a warning: the first ten, then how many more. */
export function listNames(names: ReadonlyArray<string>): string {
  const shown = names.slice(0, LISTED_NAMES).join(", ");
  const more = names.length - LISTED_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}
