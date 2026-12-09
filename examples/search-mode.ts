// Search mode with a large API: the prompt lists namespaces, and the model looks up
// the types it needs with `codemode.searchTools`. Needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { codeMode, consoleReporter, createRegistry, defaultPolicy } from "@forceps/lockgate";
import { anthropicTool } from "@forceps/lockgate/anthropic";
import { quickjs } from "@forceps/lockgate/quickjs";
import { approveInTerminal, QUESTION } from "./shared/billing.ts";
import { largeApi } from "./shared/large-api.ts";

const registry = await createRegistry(largeApi());
const full = codeMode({ registry, executor: quickjs(), policy: defaultPolicy() });
const search = codeMode({
  registry,
  executor: quickjs(),
  policy: defaultPolicy(),
  onEvent: consoleReporter(),
  api: "search",
});

console.log(`${registry.list().length} tools.`);
console.log(`Prompt with every type: ${full.description.length} characters.`);
console.log(`Prompt in search mode: ${search.description.length} characters.\n`);

const message = await new Anthropic().beta.messages.toolRunner({
  model: process.env.MODEL ?? "claude-sonnet-5-5",
  max_tokens: 4096,
  tools: [anthropicTool(search, { approve: approveInTerminal }).runnable],
  messages: [{ role: "user", content: QUESTION }],
});

for (const block of message.content) if (block.type === "text") console.log(`\n${block.text}`);
