/** Everything the CLI does outside itself, so tests can run it without a terminal or a disk. */
export interface CliIo {
  out(text: string): void;
  err(text: string): void;
  /** Asks a yes-or-no question. Without a terminal to ask, the answer is no. */
  confirm(question: string): Promise<boolean>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  /** Loads the host's module that exports the code tool. */
  importModule(path: string): Promise<Record<string, unknown>>;
}

/** What `main` returns: the process's exit code. */
export const EXIT = { ok: 0, failed: 1, usage: 2 } as const;
