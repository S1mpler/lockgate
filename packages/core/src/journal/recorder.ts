import {
  JOURNAL_FORMAT_VERSION,
  type Journal,
  type RunEvent,
  type RunEventBody,
} from "./events.js";

export type EventListener = (event: RunEvent) => void;

export interface Recorder {
  readonly journal: Journal;
  record(event: RunEventBody): void;
}

export function startJournal(runId: string): Journal {
  return { formatVersion: JOURNAL_FORMAT_VERSION, runId, events: [] };
}

/** Appends events to the journal and tells the listener about each one as it happens. */
export function createRecorder(journal: Journal, listener: EventListener = () => {}): Recorder {
  return {
    journal,
    record(body) {
      const event: RunEvent = {
        ...body,
        runId: journal.runId,
        seq: journal.events.length,
        at: new Date().toISOString(),
      };
      journal.events.push(event);
      listener(event);
    },
  };
}
