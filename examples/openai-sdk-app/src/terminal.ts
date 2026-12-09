import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import type { Approve } from "@forceps/lockgate";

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

/** Prints each script the model hands to the code tool. */
export function printScript(call: { name: string; arguments: string }): void {
  console.log(`\n→ ${call.name}\n${scriptOf(call.arguments)}\n`);
}

function scriptOf(args: string): string {
  const input: unknown = JSON.parse(args);
  const isCodeInput = typeof input === "object" && input !== null && "code" in input;
  return isCodeInput ? String(input.code) : args;
}
