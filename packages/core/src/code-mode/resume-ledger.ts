/**
 * Remembers which pauses of a run were already resumed, so a tool call a human approved
 * runs once, even when the same waiting call is resumed twice.
 */
export interface ResumeLedger {
  /**
   * Returns true the first time it sees `pauseId` and false every time after.
   * With several processes, back it with a shared store and make the check and the write
   * one atomic step, such as `SET key NX` in Redis or an insert on a unique key.
   */
  claim(pauseId: string): boolean | Promise<boolean>;
}

/** Remembers pauses in this process's memory, for as long as the process runs. */
export function inMemoryResumeLedger(): ResumeLedger {
  const claimed = new Set<string>();
  return {
    claim(pauseId) {
      if (claimed.has(pauseId)) return false;
      claimed.add(pauseId);
      return true;
    },
  };
}

/** Shared by every code tool in this process, because a resume usually builds a new code tool. */
export const PROCESS_RESUME_LEDGER = inMemoryResumeLedger();
