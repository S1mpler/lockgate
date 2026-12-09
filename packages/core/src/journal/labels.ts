import type { Journal, RunEvent } from "./events.js";

/**
 * The labels of all data a run has read, sorted: the host's labels for the run and the labels
 * of every tool output it got. Pass them as `labels` to the next run in the same conversation,
 * because the model has read the result and may carry the data into its next script.
 */
export function labelsOf(journal: Journal): string[] {
  return sortedUnion(journal.events.map(labelsOfEvent));
}

/** The labels one event adds to what the run has seen. */
export function labelsOfEvent(event: RunEvent): readonly string[] {
  switch (event.type) {
    case "run.started":
    case "tool.completed":
    case "tool.failed":
    case "tool.simulated":
      return event.labels ?? [];
    default:
      return [];
  }
}

export function sortedUnion(lists: Iterable<readonly string[]>): string[] {
  const all = new Set<string>();
  for (const list of lists) for (const label of list) all.add(label);
  return [...all].sort();
}

/** The labels, sorted and without repeats, or nothing when there are none, so a journal stays unchanged. */
export function labelsField(labels: Iterable<string>): { labels?: string[] } {
  const sorted = sortedUnion([[...labels]]);
  return sorted.length === 0 ? {} : { labels: sorted };
}
