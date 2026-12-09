import type { Journal } from "../journal/events.js";

/**
 * The units each quota charged in a run, by quota name. Use it to meter usage for billing:
 * `onRun` gives every finished run with its journal, and the host knows whose run it was.
 * A resumed run keeps the events from before its pause, so each charge counts once.
 */
export function usageOf(journal: Journal): Record<string, number> {
  const usage: Record<string, number> = {};
  for (const event of journal.events) {
    if (event.type === "quota.charged") {
      usage[event.quota] = (usage[event.quota] ?? 0) + event.units;
    }
  }
  return usage;
}
