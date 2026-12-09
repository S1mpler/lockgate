import { parseArgs } from "node:util";
import { initCommand } from "./init-command.js";
import { type CliIo, EXIT } from "./io.js";
import { journalCommand } from "./journal-command.js";
import { UsageError } from "./load-code-tool.js";
import { runCommand } from "./run-command.js";
import { typingsCommand } from "./typings-command.js";

export const USAGE = `Usage: lockgate <command>

  init [file]                       Write a starter module with two tools. Defaults to lockgate.config.ts.
      --adapter <name>              Also write lockgate.agent.ts, an agent that gives the code tool to a model:
                                    ai-sdk, anthropic, openai, openai-agents, langchain or mcp-server.
  typings <module>                  Print the prompt and the .d.ts the model sees, and their size.
  run <module> [script-file]        Run a script against your tools and policy, without a model.
      --code <script>               The script itself, instead of a file.
      --context <json>              The host context of the run.
      --yes                         Approve every call the policy asks about, without asking.
      --journal <file>              Save the run's journal as JSON.
  journal <journal.json>            Print a stored journal.
      --html <file>                 Write it as a timeline page instead.

<module> exports the code tool as "default" or "code": the result of codeMode, or a function that returns it.
TypeScript modules need a Node that loads them, 23.6 or later, or a loader: NODE_OPTIONS="--import tsx".`;

/** Runs the CLI with the given arguments and returns the exit code. */
export async function main(argv: readonly string[], io: CliIo): Promise<number> {
  try {
    return await dispatch(argv, io);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.err(error.message);
    return EXIT.usage;
  }
}

async function dispatch(argv: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      code: { type: "string" },
      context: { type: "string" },
      yes: { type: "boolean", default: false },
      journal: { type: "string" },
      html: { type: "string" },
      adapter: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, first, second] = positionals;

  if (values.help || command === undefined) {
    io.out(USAGE);
    return values.help ? EXIT.ok : EXIT.usage;
  }
  switch (command) {
    case "init":
      return initCommand(io, {
        ...(first !== undefined && { path: first }),
        ...(values.adapter !== undefined && { adapter: values.adapter }),
      });
    case "typings":
      return typingsCommand(
        io,
        required(first, "typings needs the module that exports the code tool."),
      );
    case "run":
      return runCommand(io, {
        modulePath: required(first, "run needs the module that exports the code tool."),
        script: scriptOf(second, values.code),
        yes: values.yes,
        ...(values.context !== undefined && { context: values.context }),
        ...(values.journal !== undefined && { journalPath: values.journal }),
      });
    case "journal":
      return journalCommand(io, required(first, "journal needs the journal file."), values.html);
    default:
      throw new UsageError(`No command "${command}".\n\n${USAGE}`);
  }
}

function required(value: string | undefined, message: string): string {
  if (value === undefined) throw new UsageError(`${message}\n\n${USAGE}`);
  return value;
}

function scriptOf(file: string | undefined, inline: string | undefined) {
  if (file !== undefined && inline !== undefined) {
    throw new UsageError("Give the script as a file or with --code, not both.");
  }
  if (inline !== undefined) return { inline };
  return { file: required(file, "run needs a script file, or the script with --code.") };
}
