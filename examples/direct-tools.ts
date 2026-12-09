// Direct tools with a large API: the model calls the billing tools directly for one lookup,
// writes code on them without a search, and searches only for the rest. Needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { codeMode, consoleReporter, createRegistry, defaultPolicy } from "@forceps/lockgate";
import { anthropicTools } from "@forceps/lockgate/anthropic";
import { quickjs } from "@forceps/lockgate/quickjs";
import { approveInTerminal, QUESTION } from "./shared/billing.ts";
import { largeApi } from "./shared/large-api.ts";

const code = codeMode({
  registry: await createRegistry(largeApi()),
  executor: quickjs(),
  policy: defaultPolicy(),
  onEvent: consoleReporter(),
  api: "search",
  direct: ["billing"],
});
const tools = anthropicTools(code, { approve: approveInTerminal });

console.log(`The model gets: ${tools.definitions.map((tool) => tool.name).join(", ")}.\n`);

const questions = ["How many invoices does customer cus-007 have?", QUESTION];

for (const question of questions) {
  console.log(`\n> ${question}`);
  const message = await new Anthropic().beta.messages.toolRunner({
    model: process.env.MODEL ?? "claude-sonnet-5-5",
    max_tokens: 4096,
    tools: tools.runnables,
    messages: [{ role: "user", content: question }],
  });
  for (const block of message.content) if (block.type === "text") console.log(`\n${block.text}`);
}
