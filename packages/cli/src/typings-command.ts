import { type CliIo, EXIT } from "./io.js";
import { loadCodeTool } from "./load-code-tool.js";

/** A rough count for comparing prompts, not a tokenizer: English and code average about four characters a token. */
const CHARACTERS_PER_TOKEN = 4;

/** Prints the prompt and the `.d.ts` the model sees, and how large they are. */
export async function typingsCommand(io: CliIo, modulePath: string): Promise<number> {
  const code = await loadCodeTool(io, modulePath);
  const direct = code.direct.map((tool) => tool.name);

  io.out(section("Prompt of the code tool", code.description));
  io.out(section("Typings", code.typings));
  io.out(
    [
      `prompt: ${size(code.description)}`,
      `typings: ${size(code.typings)}`,
      `direct tools: ${direct.length === 0 ? "none" : direct.join(", ")}`,
    ].join("\n"),
  );
  return EXIT.ok;
}

function section(title: string, body: string): string {
  return `── ${title} ${"─".repeat(Math.max(0, 60 - title.length))}\n${body}\n`;
}

function size(text: string): string {
  const tokens = Math.round(text.length / CHARACTERS_PER_TOKEN);
  return `${text.length} characters, about ${tokens} tokens`;
}
