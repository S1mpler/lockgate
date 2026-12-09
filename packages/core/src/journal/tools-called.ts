import type { Journal } from "./events.js";

/** The names of the tools a run called, each once, in the order of their first call. */
export function toolsCalledIn(journal: Journal): string[] {
  const names = journal.events.flatMap((event) =>
    event.type === "tool.requested" ? [event.tool] : [],
  );
  return [...new Set(names)];
}
