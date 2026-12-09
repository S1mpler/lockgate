import { type Answer, formatJournal, type Json, runToEnd } from "@forceps/lockgate-core";
import { type CliIo, EXIT } from "./io.js";
import { loadCodeTool, UsageError } from "./load-code-tool.js";

export interface RunCommandOptions {
  modulePath: string;
  /** A file with the script, or the script itself with `inline`. */
  script: { file: string } | { inline: string };
  /** JSON text of the host context. */
  context?: string;
  /** Answer yes to every call the policy asks about, without asking. */
  yes: boolean;
  /** Where to save the journal. */
  journalPath?: string;
}

/** Runs one script against the host's tools and policy, without a model. */
export async function runCommand(io: CliIo, options: RunCommandOptions): Promise<number> {
  const code = await loadCodeTool(io, options.modulePath);
  const script =
    "file" in options.script ? await io.readFile(options.script.file) : options.script.inline;
  const context = parseContext(options.context);

  const run = await runToEnd(
    code,
    { code: script },
    async (pending): Promise<Answer> => {
      const question = `${pending.prompt}\n  ${pending.tool}(${JSON.stringify(pending.input)}) [rule ${pending.rule}]`;
      if (options.yes || (await io.confirm(question))) return { kind: "allow" };
      return { kind: "deny", reason: "The person at the terminal said no." };
    },
    context === undefined ? {} : { context },
  );

  io.out(formatJournal(run.journal));
  if (options.journalPath !== undefined) {
    await io.writeFile(options.journalPath, `${JSON.stringify(run.journal, null, 2)}\n`);
    io.out(`journal saved to ${options.journalPath}`);
  }
  if (run.status === "failed") {
    io.err(
      run.error.codeExcerpt
        ? `${run.error.message}\n\n${run.error.codeExcerpt}`
        : run.error.message,
    );
    return EXIT.failed;
  }
  io.out(JSON.stringify(run.value, null, 2));
  return EXIT.ok;
}

function parseContext(text: string | undefined): Json | undefined {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as Json;
  } catch (error) {
    throw new UsageError(`--context must be JSON: ${(error as Error).message}`);
  }
}
