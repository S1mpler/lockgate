import type { RunEvent } from "../journal/events.js";
import type { EventListener } from "../journal/recorder.js";
import { describeEvent } from "./describe-event.js";

export interface ConsoleReporterOptions {
  /** Where the lines go. Defaults to `console.log`. */
  write?: (line: string) => void;
}

const RUN_ID_LENGTH = 8;

/**
 * Prints every step of a run as it happens, for local development.
 * Pass it as `onEvent`. It prints tool inputs and outputs, so do not use it where logs must stay clean of user data.
 */
export function consoleReporter(options: ConsoleReporterOptions = {}): EventListener {
  const write = options.write ?? printToConsole;
  const toolNames = new Map<string, string>();
  const keyOf = (event: RunEvent, callId: string) => `${event.runId}/${callId}`;

  return (event) => {
    if (event.type === "tool.requested") toolNames.set(keyOf(event, event.callId), event.tool);

    const toolOf = (callId: string) => toolNames.get(keyOf(event, callId)) ?? callId;
    const prefix = `[lockgate ${event.runId.slice(0, RUN_ID_LENGTH)}]`;
    for (const line of describeEvent(event, toolOf).split("\n")) write(`${prefix} ${line}`);

    if (event.type === "run.completed" || event.type === "run.failed") {
      forgetRun(toolNames, event.runId);
    }
  };
}

function forgetRun(toolNames: Map<string, string>, runId: string): void {
  for (const key of toolNames.keys()) {
    if (key.startsWith(`${runId}/`)) toolNames.delete(key);
  }
}

function printToConsole(line: string): void {
  // biome-ignore lint/suspicious/noConsole: printing to the console is what this reporter is for
  console.log(line);
}
