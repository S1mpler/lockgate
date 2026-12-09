import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import type { Approve } from "@forceps/lockgate";
import type { TextStreamPart, ToolSet } from "ai";

/** One prompt for the whole session: the chat and the approvals take turns on it. */
const terminal = createInterface({ input: stdin, output: stdout });

/** Asks the person at the terminal before a call the policy does not allow on its own. */
export const askInTerminal: Approve = async (pending) => {
  const reply = await terminal.question(
    `\nAllow this ${pending.effects} call?\n  ${pending.tool} ${JSON.stringify(pending.input)}\n  [y/N] `,
  );
  return reply.trim().toLowerCase() === "y"
    ? { kind: "allow" }
    : { kind: "deny", reason: "The support agent at the terminal said no." };
};

/** Resolves with an empty answer when the input ends, as with Ctrl-D, so the chat ends too. */
const inputClosed = new Promise<string>((resolve) => terminal.once("close", () => resolve("")));

/** Reads questions until an empty line or the end of the input, and hands each to `answer`. */
export async function chatInTerminal(answer: (question: string) => Promise<void>): Promise<void> {
  console.log('Ask about customers, orders and refunds. Try: "Refund Globex\'s damaged orders".');
  console.log("An empty line quits.\n");
  for (;;) {
    const question = (await Promise.race([terminal.question("> "), inputClosed])).trim();
    if (question === "") break;
    await answer(question).catch((error: unknown) => console.error(`\n✗ ${String(error)}`));
    console.log("\n");
  }
  terminal.close();
}

/** Prints the model's text as it streams, and each script it hands to the code tool. */
export async function printStream(stream: AsyncIterable<TextStreamPart<ToolSet>>): Promise<void> {
  for await (const part of stream) {
    if (part.type === "text-delta") stdout.write(part.text);
    if (part.type === "tool-call") console.log(`\n\n→ ${part.toolName}\n${scriptOf(part.input)}\n`);
    if (part.type === "tool-error") console.log(`\n✗ ${String(part.error)}\n`);
    if (part.type === "error") console.log(`\n✗ ${String(part.error)}\n`);
  }
}

function scriptOf(input: unknown): string {
  const isCodeInput = typeof input === "object" && input !== null && "code" in input;
  return isCodeInput ? String(input.code) : JSON.stringify(input);
}
