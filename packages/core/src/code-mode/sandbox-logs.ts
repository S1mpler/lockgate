import type { SandboxLog } from "../executor/executor.js";
import type { Recorder } from "../journal/recorder.js";

/**
 * Records what the script logs until the log events in the journal reach `maxLogBytes`,
 * then one warning and nothing more. A script that logs in a loop would otherwise
 * fill the host's memory and every stored journal.
 */
export function recordLogsUpTo(
  recorder: Recorder,
  maxLogBytes: number,
): (entry: SandboxLog) => void {
  const encoder = new TextEncoder();
  let loggedBytes = 0;
  let isFull = false;

  return (entry) => {
    if (isFull) return;
    recorder.record({ type: "sandbox.log", ...entry });
    loggedBytes += encoder.encode(JSON.stringify(recorder.journal.events.at(-1))).length;
    if (loggedBytes <= maxLogBytes) return;

    isFull = true;
    recorder.record({
      type: "sandbox.log",
      level: "warn",
      message: `The script logged more than ${maxLogBytes} bytes. Later output was dropped.`,
    });
  };
}
