import { mkdir, writeFile } from "node:fs/promises";
import type { FinishedRun } from "@forceps/lockgate";

const RUNS_DIR = new URL("../runs/", import.meta.url);

/** Keeps the journal of a finished run as `runs/<run id>.json`: every script, call, decision and result. */
export function saveJournal(run: FinishedRun): void {
  const file = new URL(`${run.journal.runId}.json`, RUNS_DIR);
  mkdir(RUNS_DIR, { recursive: true })
    .then(() => writeFile(file, `${JSON.stringify(run.journal, null, 2)}\n`))
    .catch((error: unknown) => console.error("Could not save the journal:", error));
}
