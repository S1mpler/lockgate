import {
  formatJournal,
  isReadableJournalVersion,
  JOURNAL_FORMAT_VERSION,
  type Journal,
} from "@forceps/lockgate-core";
import { type CliIo, EXIT } from "./io.js";
import { journalPage } from "./journal-page.js";
import { UsageError } from "./load-code-tool.js";

/** Prints a stored journal, or writes it as an HTML timeline with `htmlPath`. */
export async function journalCommand(
  io: CliIo,
  journalPath: string,
  htmlPath: string | undefined,
): Promise<number> {
  const journal = parseJournal(journalPath, await io.readFile(journalPath));
  if (htmlPath === undefined) {
    io.out(formatJournal(journal));
    return EXIT.ok;
  }
  await io.writeFile(htmlPath, journalPage(journal));
  io.out(`timeline of run ${journal.runId} written to ${htmlPath}`);
  return EXIT.ok;
}

function parseJournal(path: string, text: string): Journal {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new UsageError(`${path} is not JSON: ${(error as Error).message}`);
  }
  if (!isJournal(value)) {
    throw new UsageError(
      `${path} is not a lockgate journal: it needs formatVersion, runId and events.`,
    );
  }
  if (!isReadableJournalVersion(value.formatVersion)) {
    throw new UsageError(
      `${path} has journal format version ${value.formatVersion}. This version reads versions 1 to ${JOURNAL_FORMAT_VERSION}.`,
    );
  }
  return value;
}

function isJournal(value: unknown): value is Journal {
  return (
    typeof value === "object" &&
    value !== null &&
    "formatVersion" in value &&
    "runId" in value &&
    typeof value.runId === "string" &&
    "events" in value &&
    Array.isArray(value.events)
  );
}
