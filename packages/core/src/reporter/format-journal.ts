import type { Journal } from "../journal/events.js";
import { describeEvent } from "./describe-event.js";

/**
 * A stored journal as the lines `consoleReporter` prints while a run happens,
 * so a past run reads the same as a live one.
 */
export function formatJournal(journal: Journal): string {
  const toolNames = new Map<string, string>();
  const lines: string[] = [];
  for (const event of journal.events) {
    if (event.type === "tool.requested") toolNames.set(event.callId, event.tool);
    const toolOf = (callId: string) => toolNames.get(callId) ?? callId;
    lines.push(...describeEvent(event, toolOf).split("\n"));
  }
  return lines.join("\n");
}
